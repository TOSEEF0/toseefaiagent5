package com.tosify.aiagent

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo

class ScrollIntelligence(
    private val service: AccessibilityService,
    private val stabilityEngine: UIStabilityEngine
) {

    private val TAG = "ScrollIntelligence"

    /**
     * Scroll signature to detect if the list content actually shifted or if we've hit the bottom/top.
     */
    private fun captureScrollSignature(container: AccessibilityNodeInfo): String {
        val builder = StringBuilder()
        captureSignatureRecursive(container, builder)
        return builder.toString()
    }

    private fun captureSignatureRecursive(node: AccessibilityNodeInfo?, builder: StringBuilder) {
        if (node == null) return
        val text = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""
        val resId = node.viewIdResourceName?.toString() ?: ""
        val bounds = Rect()
        node.getBoundsInScreen(bounds)
        
        if (text.isNotEmpty() || desc.isNotEmpty() || resId.isNotEmpty()) {
            builder.append("$resId:$text:$desc:${bounds.top},${bounds.bottom};")
        }
        
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                captureSignatureRecursive(child, builder)
                child.recycle()
            }
        }
    }

    /**
     * Recursively searches for scrollable containers (RecyclerView, ListView, ScrollView, etc.)
     */
    fun findScrollableContainer(node: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        if (node == null) return null
        
        val className = node.className?.toString() ?: ""
        val isScrollableClass = className.contains("RecyclerView") || 
                              className.contains("ListView") || 
                              className.contains("ScrollView") || 
                              className.contains("NestedScrollView") || 
                              node.isScrollable
        
        if (isScrollableClass && node.isVisibleToUser) {
            return AccessibilityNodeInfo.obtain(node)
        }
        
        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                val found = findScrollableContainer(child)
                child.recycle()
                if (found != null) return found
            }
        }
        return null
    }

    /**
     * Performs dynamic scrolling to locate and return the target node, with end-detection.
     */
    fun scrollAndFindNode(
        targetType: String,
        targetValue: String,
        direction: String = "down",
        maxScrollAttempts: Int = 10
    ): AccessibilityNodeInfo? {
        Log.i(TAG, "Starting Dynamic Scroll Intelligence for '$targetValue' ($targetType) in direction: $direction")
        
        var attempts = 0
        var lastSignature = ""
        val displayMetrics = service.resources.displayMetrics
        val width = displayMetrics.widthPixels
        val height = displayMetrics.heightPixels

        while (attempts < maxScrollAttempts) {
            val root = service.rootInActiveWindow ?: return null
            
            // 1. Check if the element is already on screen and visible
            val matchedNodes = findNodesOnScreen(root, targetType, targetValue)
            if (matchedNodes.isNotEmpty()) {
                Log.i(TAG, "Target element '$targetValue' found on screen!")
                root.recycle()
                return matchedNodes[0]
            }

            // 2. Identify scrollable container to perform focused gesture
            val scrollContainer = findScrollableContainer(root)
            val scrollBounds = Rect()
            if (scrollContainer != null) {
                scrollContainer.getBoundsInScreen(scrollBounds)
                Log.d(TAG, "Found scrollable container: ${scrollContainer.className} with bounds $scrollBounds")
            } else {
                // Use screen middle as safe default bounds
                scrollBounds.set(0, (height * 0.2).toInt(), width, (height * 0.8).toInt())
                Log.d(TAG, "No scrollable container found, defaulting to screen area bounds: $scrollBounds")
            }

            // 3. Record scroll signature before dispatching scroll gesture
            val currentSignature = scrollContainer?.let { captureScrollSignature(it) } ?: captureScreenSignature(root)
            if (currentSignature == lastSignature) {
                Log.i(TAG, "Dynamic End Detection: Signature matches previous scroll. Scroll boundaries reached.")
                scrollContainer?.recycle()
                root.recycle()
                break
            }
            lastSignature = currentSignature

            // 4. Dispatch coordinates-based gesture inside bounds
            val gestureSucceeded = performScrollGesture(scrollBounds, direction)
            scrollContainer?.recycle()
            root.recycle()

            if (!gestureSucceeded) {
                Log.w(TAG, "Scroll gesture failed to complete.")
                break
            }

            // 5. Reactive Waiting: wait for UI to stabilize
            stabilityEngine.waitForStability(maxWaitMs = 1500L, targetConfidence = 0.95, minStableStreak = 2)
            attempts++
        }

        Log.w(TAG, "Target element '$targetValue' not found within $attempts scroll attempts.")
        return null
    }

    private fun captureScreenSignature(root: AccessibilityNodeInfo): String {
        val builder = StringBuilder()
        captureSignatureRecursive(root, builder)
        return builder.toString()
    }

    private fun performScrollGesture(bounds: Rect, direction: String): Boolean {
        val startX = bounds.centerX().toFloat()
        var startY = 0f
        var endY = 0f

        val heightPadding = (bounds.height() * 0.2).toInt()
        if (direction.lowercase() == "up" || direction.lowercase() == "backward") {
            // Scroll Up (Move finger from top to bottom)
            startY = bounds.top.toFloat() + heightPadding
            endY = bounds.bottom.toFloat() - heightPadding
        } else {
            // Scroll Down (Move finger from bottom to top)
            startY = bounds.bottom.toFloat() - heightPadding
            endY = bounds.top.toFloat() + heightPadding
        }

        val path = Path()
        path.moveTo(startX, startY)
        path.lineTo(startX, endY)

        val gestureBuilder = GestureDescription.Builder()
        gestureBuilder.addStroke(GestureDescription.StrokeDescription(path, 0, 450))

        val latch = java.util.concurrent.CountDownLatch(1)
        var success = false

        service.dispatchGesture(gestureBuilder.build(), object : AccessibilityService.GestureResultCallback() {
            override fun onCompleted(gestureDescription: GestureDescription?) {
                success = true
                latch.countDown()
            }
            override fun onCancelled(gestureDescription: GestureDescription?) {
                success = false
                latch.countDown()
            }
        }, null)

        try {
            latch.await(2000, java.util.concurrent.TimeUnit.MILLISECONDS)
        } catch (e: Exception) {
            Log.e(TAG, "Error waiting for scroll gesture", e)
        }
        return success
    }

    private fun findNodesOnScreen(root: AccessibilityNodeInfo, targetType: String, targetValue: String): List<AccessibilityNodeInfo> {
        val list = mutableListOf<AccessibilityNodeInfo>()
        findNodesRecursive(root, targetType, targetValue, list)
        return list
    }

    private fun findNodesRecursive(
        node: AccessibilityNodeInfo?,
        targetType: String,
        targetValue: String,
        results: MutableList<AccessibilityNodeInfo>
    ) {
        if (node == null) return
        val viewId = node.viewIdResourceName?.toString() ?: ""
        val text = node.text?.toString() ?: ""
        val desc = node.contentDescription?.toString() ?: ""

        val isMatch = when (targetType.lowercase()) {
            "resource_id" -> viewId.equals(targetValue, ignoreCase = true)
            "text" -> text.contains(targetValue, ignoreCase = true)
            "content_desc" -> desc.contains(targetValue, ignoreCase = true)
            else -> text.contains(targetValue, ignoreCase = true) || 
                    desc.contains(targetValue, ignoreCase = true) || 
                    viewId.contains(targetValue, ignoreCase = true)
        }

        if (isMatch && node.isVisibleToUser) {
            results.add(AccessibilityNodeInfo.obtain(node))
        }

        for (i in 0 until node.childCount) {
            val child = node.getChild(i)
            if (child != null) {
                findNodesRecursive(child, targetType, targetValue, results)
                child.recycle()
            }
        }
    }
}
