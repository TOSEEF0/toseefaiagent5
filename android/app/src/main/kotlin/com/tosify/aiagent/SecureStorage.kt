package com.tosify.aiagent

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class SecureStorage(context: Context) {

    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val sharedPrefs = EncryptedSharedPreferences.create(
        context,
        "tosify_secure_prefs",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    fun saveApiKeySource(source: String) {
        sharedPrefs.edit().putString("api_key_source", source).apply()
    }

    fun getApiKeySource(): String {
        return sharedPrefs.getString("api_key_source", "builtin") ?: "builtin"
    }

    fun saveCustomKeys(keysJson: String) {
        sharedPrefs.edit().putString("custom_keys", keysJson).apply()
    }

    fun getCustomKeys(): String {
        return sharedPrefs.getString("custom_keys", "") ?: ""
    }

    fun saveAiConfig(provider: String, endpoint: String, model: String) {
        sharedPrefs.edit()
            .putString("ai_provider", provider)
            .putString("custom_endpoint", endpoint)
            .putString("custom_model", model)
            .apply()
    }

    fun getAiProvider(): String {
        return sharedPrefs.getString("ai_provider", "gemini") ?: "gemini"
    }

    fun getCustomEndpoint(): String {
        return sharedPrefs.getString("custom_endpoint", "https://api.together.xyz/v1") ?: "https://api.together.xyz/v1"
    }

    fun getCustomModel(): String {
        return sharedPrefs.getString("custom_model", "meta-llama/Llama-3-8b-chat-hf") ?: "meta-llama/Llama-3-8b-chat-hf"
    }

    fun saveServerUrl(url: String) {
        sharedPrefs.edit().putString("server_url", url).apply()
    }

    fun getServerUrl(): String {
        return sharedPrefs.getString("server_url", "https://ais-pre-n2ohkhi5zxpvmf2cyh2ldv-248674823966.asia-southeast1.run.app") ?: "https://ais-pre-n2ohkhi5zxpvmf2cyh2ldv-248674823966.asia-southeast1.run.app"
    }
}
