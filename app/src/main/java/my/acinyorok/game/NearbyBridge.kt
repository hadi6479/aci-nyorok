package my.acinyorok.game

import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.AdvertisingOptions
import com.google.android.gms.nearby.connection.ConnectionInfo
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback
import com.google.android.gms.nearby.connection.ConnectionResolution
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo
import com.google.android.gms.nearby.connection.DiscoveryOptions
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback
import com.google.android.gms.nearby.connection.Payload
import com.google.android.gms.nearby.connection.PayloadCallback
import com.google.android.gms.nearby.connection.PayloadTransferUpdate
import com.google.android.gms.nearby.connection.Strategy
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Jambatan JavaScript <-> Google Nearby Connections (Bluetooth + WiFi Direct), bentuk bintang:
 * seorang tuan rumah (hos) + sehingga 3 pemain lain.
 * JS memanggil: AndroidNearby.host(nama, maks), join(nama), send(teks), sendTo(id, teks), stop()
 * Android memanggil balik: window.nearbyEvent(jenis, data)
 *   jenis: status, error, peer (JSON {id,name}), left (id), connected (hos id), message (JSON {from,d})
 */
class NearbyBridge(private val act: MainActivity, private val web: WebView) {

    private val client = Nearby.getConnectionsClient(act)
    private val serviceId = "my.acinyorok.game"
    private val strategy = Strategy.P2P_STAR

    private val endpoints = ConcurrentHashMap<String, String>()
    private val pendingNames = ConcurrentHashMap<String, String>()
    private var nick = "Pemain"
    private var isHost = false
    private var maxPeers = 3
    private var requested = false

    fun emit(type: String, data: String = "") {
        val js = "window.nearbyEvent && window.nearbyEvent(${JSONObject.quote(type)}, ${JSONObject.quote(data)})"
        act.runOnUiThread { web.evaluateJavascript(js, null) }
    }

    private val payloadCb = object : PayloadCallback() {
        override fun onPayloadReceived(endpointId: String, payload: Payload) {
            val bytes = payload.asBytes() ?: return
            val o = JSONObject()
            o.put("from", endpointId)
            o.put("d", String(bytes, Charsets.UTF_8))
            emit("message", o.toString())
        }
        override fun onPayloadTransferUpdate(endpointId: String, update: PayloadTransferUpdate) {}
    }

    private val connCb = object : ConnectionLifecycleCallback() {
        override fun onConnectionInitiated(endpointId: String, info: ConnectionInfo) {
            if (isHost && endpoints.size >= maxPeers) {
                client.rejectConnection(endpointId)
                return
            }
            pendingNames[endpointId] = info.endpointName
            emit("status", "Menyambung dengan ${info.endpointName}...")
            client.acceptConnection(endpointId, payloadCb)
        }
        override fun onConnectionResult(endpointId: String, result: ConnectionResolution) {
            val name = pendingNames.remove(endpointId) ?: "Pemain"
            if (result.status.isSuccess) {
                endpoints[endpointId] = name
                if (isHost) {
                    val o = JSONObject(); o.put("id", endpointId); o.put("name", name)
                    emit("peer", o.toString())
                    if (endpoints.size >= maxPeers) client.stopAdvertising()
                } else {
                    client.stopDiscovery()
                    emit("connected", endpointId)
                }
            } else {
                requested = false
                emit("status", "Sambungan gagal. Cuba lagi.")
            }
        }
        override fun onDisconnected(endpointId: String) {
            if (endpoints.remove(endpointId) != null) emit("left", endpointId)
        }
    }

    private val discoveryCb = object : EndpointDiscoveryCallback() {
        override fun onEndpointFound(endpointId: String, info: DiscoveredEndpointInfo) {
            if (requested || endpoints.isNotEmpty()) return
            requested = true
            emit("status", "Jumpa bilik ${info.endpointName}. Menyambung...")
            client.requestConnection(nick, endpointId, connCb)
                .addOnFailureListener {
                    requested = false
                    emit("status", "Gagal menyambung: ${it.message}")
                }
        }
        override fun onEndpointLost(endpointId: String) {}
    }

    @JavascriptInterface
    fun host(name: String, max: Int) {
        nick = name.ifBlank { "Pemain" }
        act.runOnUiThread {
            act.withNearbyPermissions {
                reset()
                isHost = true
                maxPeers = max.coerceIn(1, 3)
                client.startAdvertising(nick, serviceId, connCb, AdvertisingOptions.Builder().setStrategy(strategy).build())
                    .addOnSuccessListener { emit("status", "Menunggu pemain berdekatan... (Bluetooth & Lokasi mesti hidup)") }
                    .addOnFailureListener { emit("error", it.message ?: "Gagal mula bilik") }
            }
        }
    }

    @JavascriptInterface
    fun join(name: String) {
        nick = name.ifBlank { "Pemain" }
        act.runOnUiThread {
            act.withNearbyPermissions {
                reset()
                isHost = false
                client.startDiscovery(serviceId, discoveryCb, DiscoveryOptions.Builder().setStrategy(strategy).build())
                    .addOnSuccessListener { emit("status", "Mencari bilik berdekatan...") }
                    .addOnFailureListener { emit("error", it.message ?: "Gagal mencari") }
            }
        }
    }

    @JavascriptInterface
    fun send(msg: String) {
        if (endpoints.isEmpty()) return
        client.sendPayload(endpoints.keys.toList(), Payload.fromBytes(msg.toByteArray(Charsets.UTF_8)))
    }

    @JavascriptInterface
    fun sendTo(id: String, msg: String) {
        if (!endpoints.containsKey(id)) return
        client.sendPayload(id, Payload.fromBytes(msg.toByteArray(Charsets.UTF_8)))
    }

    @JavascriptInterface
    fun stopAdvertising() {
        act.runOnUiThread { client.stopAdvertising() }
    }

    @JavascriptInterface
    fun stop() {
        act.runOnUiThread { reset() }
    }

    private fun reset() {
        requested = false
        endpoints.clear()
        pendingNames.clear()
        client.stopAdvertising()
        client.stopDiscovery()
        client.stopAllEndpoints()
    }

    fun shutdown() {
        try { reset() } catch (_: Exception) {}
    }
}
