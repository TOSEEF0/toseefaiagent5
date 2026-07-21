package com.tosify.aiagent

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo

class UIStabilityEngine(private val service: AccessibilityService) {

    private val TAG = "UIStabilityEngine"

    data class UIState(
        val nodeCount: Int,
        val treeHash: Int,
        val windowId: Int,
        val activePackage: String,
        val focusedElementId: String,
        val scrollStateHash: Int,
        val hasProgressBar: Boolean,
        val isKeyboardVisible: Boolean
    )

    /**
     * Continuously evaluates layout stability and accessibility tree state.
     * Returns true when the stability confidence exceeds the required threshold,
     * ensuring actions are only executed when the UI is completely ready.
     */
    fun waitForStability(
        maxWaitMs: Long = 3000L,
        targetConfidence: Double = 0.95,
        minStableStreak: Int = 3
    ): Boolean {
        val startTime = System.currentTimeMillis()
        var previousState: UIState? = null
        var stableStreak = 0
        val checkInterval = 80L

        while (System.currentTimeMillis() - startTime < maxWaitMs) {
            val root = service.rootInActiveWindow
            if (root == null) {
                Thread.sleep(checkInterval)
                continue
            }

            val currentState = captureState(root)
            root.recycle()

            if (previousState != null) {
                val confidence = calculateConfidence(previousState, currentState)
                
                // If there's an active progress bar, artificially lower confidence to wait for load completion
                val adjustedConfidence = if (currentState.hasProgressBar) {
                    (confidence - 0.3).coerceAtLeast(0.0)
                } else {
                    confidence
                }

                if (adjustedConfidence >= targetConfidence) {
                    stableStreak++
                    if (stableStreak >= minStableStreak) {
                        Log.d(TAG, "UI stable. Streak: $stableStreak, Confidence: ${String.format("%.2f", adjustedConfidence)}, Nodes: ${currentState.nodeCount}")
                        return true
                    }
                } else {
                    stableStreak = 0
                    Log.v(TAG, "UI unstable. Confidence: ${String.format("%.2f", adjustedConfidence)} / Required: $targetConfidence")
                }
            }
            previousState = currentState
            Thread.sleep(checkInterval)
        }
        
        Log.w(TAG, "UI stability timeout exceeded. Executing with best effort.")
        return false
    }

    private fun captureState(root: AccessibilityNodeInfo): UIState {
        val nodeCount = countNodes(root)
        val treeHash = getNodeStructureHash(root)
        val windowId = root.windowId
        val activePackage = root.packageName?.toString() ?: ""
        
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        val focusedElementId = focused?.viewIdResourceName?.toString() ?: ""
        focused?.recycle()

        val scrollStateHash = getScrollStateHash(root)
        val hasProgressBar = detectProgressBar(root)
        val isKeyboardVisible = detectKeyboard(root)

        return UIState(
            nodeCount = nodeCount,
            treeHash = treeHash,
            windowId = windowId,
            activePackage = activePackage,
            focusedElementId = focusedElementId,
            scrollStateHash = scrollStateHash,
            hasProgressBar = hasProgressBar,
            isKeyboardVisible = isKeyboardVisible
        )
    }

    private fun countNodes(node: AccessibilityNodeInfo?): Int {
        if (node == null) return 0
        var count = 1
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                count += countNodes(child)
                child.recycle()
            }
        }
        return count
    }

    private fun getNodeStructureHash(node: AccessibilityNodeInfo?): Int {
        if (node == null) return 0
        var hash = (node.className?.hashCode() ?: 0) + (node.viewIdResourceName?.hashCode() ?: 0)
        
        val rect = Rect()
        node.getBoundsInScreen(rect)
        hash += rect.hashCode()

        // Include text or content description length to detect typing / layout updates
        hash += (node.text?.length ?: 0) * 31
        hash += (node.contentDescription?.length ?: 0) * 17

        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                hash += getNodeStructureHash(child)
                child.recycle()
            }
        }
        return hash
    }

    private fun getScrollStateHash(node: AccessibilityNodeInfo?): Int {
        if (node == null) return 0
        var hash = 0
        
        // Match scrollable class names or nodes with isScrollable
        val className = node.className?.toString() ?: ""
        val isScrollableClass = className.contains("RecyclerView") || 
                              className.contains("ListView") || 
                              className.contains("ScrollView") || 
                              className.contains("ViewPager")
        
        if (node.isScrollable || isScrollableClass) {
            hash += 1
            val rect = Rect()
            node.getBoundsInScreen(rect)
            hash += rect.hashCode()
        }
        
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                hash += getScrollStateHash(child)
                child.recycle()
            }
        }
        return hash
    }

    private fun detectProgressBar(node: AccessibilityNodeInfo?): Boolean {
        if (node == null) return false
        val className = node.className?.toString() ?: ""
        if (className.contains("ProgressBar") || className.contains("ProgressIndicator")) {
            return true
        }
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                val found = detectProgressBar(child)
                child.recycle()
                if (found) return true
            }
        }
        return false
    }

    private fun detectKeyboard(root: AccessibilityNodeInfo): Boolean {
        // Find if input method or keyboard is active by checking window sizes or active components
        // On modern Android, keyboard window can be identified via package name or relative bounds
        val bounds = Rect()
        root.getBoundsInScreen(bounds)
        val screenHeight = service.resources.displayMetrics.heightPixels
        
        // If there's an active focus and bounds are pushed, or keyboard package is present
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        val isFocused = focused != null
        focused?.recycle()

        // Check if package is IME (Input Method Editor)
        val pkg = root.packageName?.toString() ?: ""
        val isKeyboardPkg = pkg.contains("inputmethod") || pkg.contains("keyboard") || pkg.contains("gboard")

        return isKeyboardPkg || (isFocused && bounds.bottom < screenHeight * 0.85)
    }

    private fun calculateConfidence(s1: UIState, s2: UIState): Double {
        var score = 0.0
        var total = 0.0

        // 1. Node Count Stability (Weight: 2.0)
        total += 2.0
        if (s1.nodeCount == s2.nodeCount) {
            score += 2.0
        } else {
            val diff = Math.abs(s1.nodeCount - s2.nodeCount).toDouble()
            val ratio = (1.0 - (diff / Math.max(s1.nodeCount, s2.nodeCount))).coerceAtLeast(0.0)
            score += 2.0 * ratio
        }

        // 2. Tree Structure Hash Stability (Weight: 3.0)
        total += 3.0
        if (s1.treeHash == s2.treeHash) {
            score += 3.0
        }

        // 3. Window ID Stability (Weight: 1.5)
        total += 1.5
        if (s1.windowId == s2.windowId) {
            score += 1.5
        }

        // 4. Active Package Stability (Weight: 1.0)
        total += 1.0
        if (s1.activePackage == s2.activePackage) {
            score += 1.0
        }

        // 5. Input Focus Stability (Weight: 1.0)
        total += 1.0
        if (s1.focusedElementId == s2.focusedElementId) {
            score += 1.0
        }

        // 6. Scroll Position/State Stability (Weight: 1.5)
        total += 1.5
        if (s1.scrollStateHash == s2.scrollStateHash) {
            score += 1.5
        }

        // 7. Keyboard Visibility Stability (Weight: 1.0)
        total += 1.0
        if (s1.isKeyboardVisible == s2.isKeyboardVisible) {
            score += 1.0
        }

        return score / total
    }
}
