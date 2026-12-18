package dev.explorer

import androidx.compose.runtime.*
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.*
import kotlinx.serialization.*
import kotlinx.serialization.json.Json
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.HttpUrl.Companion.toHttpUrl

@Serializable data class Attribute(val name:String, val value:String)
@Serializable data class Product(
    val id:Long, val title:String, val description:String, val price:Double, val image:String,
    val category:String, val kind:String, val attributes:List<Attribute>
) {
    val cents get() = Math.round(price * 100)
}
@Serializable data class Page(val items:List<Product>, val page:Int, val pages:Int)
@Serializable data class Detail(val product:Product, val recommendations:List<Product>)
@Serializable data class Credentials(val email:String, val password:String)
@Serializable data class Session(val token:String)
@Serializable data class Line(val id:Long, val quantity:Int)
@Serializable data class Snapshot(val basket:Basket, val products:List<Product>)
@Serializable data class Basket(val cart:List<Line> = emptyList(), val favorites:List<Long> = emptyList(), val version:Long = 0) {
    // Android submits a single user action at a time.
    fun rebase(desired:Basket, latest:Basket):Basket? {
        val before = cart.associate { it.id to it.quantity }
        val after = desired.cart.associate { it.id to it.quantity }
        val merged = latest.cart.associate { it.id to it.quantity }.toMutableMap()
        for (id in before.keys + after.keys) {
            val target = after[id]
            if (before[id] == target || merged[id] == target) continue
            if (before[id] != merged[id]) return null
            if (target == null) merged.remove(id) else merged[id] = target
        }
        val saved = (latest.favorites - (favorites - desired.favorites).toSet()) +
            (desired.favorites - favorites)
        return latest.copy(cart=merged.map { Line(it.key,it.value) },favorites=saved.distinct())
    }
    fun subtotal(products:Map<Long,Product>):Long? {
        var total = 0L
        for (line in cart) {
            val product = products[line.id] ?: return null
            total += product.cents * line.quantity
        }
        return total
    }
    fun toggle(id:Long) = copy(favorites = if (id in favorites) favorites - id else favorites + id)
    fun adjust(id:Long, delta:Int):Basket {
        val count = ((cart.find { it.id == id }?.quantity ?: 0) + delta).coerceIn(0,99)
        return copy(cart = cart.filterNot { it.id == id } + if (count > 0) listOf(Line(id,count)) else emptyList())
    }
}

class Explorer:ViewModel() {
    private val http = OkHttpClient()
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private var token:String? = null
    var loggedIn by mutableStateOf(false)
    var products by mutableStateOf(emptyList<Product>())
    var page by mutableIntStateOf(1)
    var pages by mutableIntStateOf(1)
    var basket by mutableStateOf(Basket())
    var savedProducts by mutableStateOf(mapOf<Long,Product>())
    var related by mutableStateOf(emptyList<Product>())
    val subtotal get() = basket.subtotal(savedProducts)
    var query by mutableStateOf("")
        private set
    var selected by mutableStateOf<Product?>(null)
    var busy by mutableStateOf(false)
    var error by mutableStateOf("")
    private suspend inline fun <reified T> call(path:String, method:String = "GET", payload:String? = null):T =
        withContext(Dispatchers.IO) {
            val request = Request.Builder().url(BuildConfig.API_URL + path)
                .method(method,payload?.toRequestBody("application/json".toMediaType()))
            token?.let { request.header("Authorization","Bearer $it") }
            http.newCall(request.build()).execute().use { result ->
                if (result.code == 401) throw Unauthorized()
                if (result.code == 409) throw StaleBasket()
                check(result.isSuccessful) { "Request failed (${result.code})" }
                json.decodeFromString<T>(requireNotNull(result.body).string())
            }
        }
    private class Unauthorized:Exception()
    private class StaleBasket:Exception()
    private fun runTask(block:suspend () -> Unit) {
        if (busy) return
        viewModelScope.launch {
            busy = true
            error = ""
            try { block() }
            catch (e:CancellationException) { throw e }
            catch (e:Unauthorized) { logout(); error = "Check your credentials or sign in again." }
            catch (e:Exception) { error = e.message ?: "Network error" }
            finally { busy = false }
        }
    }
    fun load(n:Int, search:String = query) = runTask {
        val params = BuildConfig.API_URL.toHttpUrl().newBuilder()
            .addQueryParameter("q",search.trim()).addQueryParameter("page",n.toString()).build()
        val response = call<Page>("products?${params.encodedQuery}")
        query = search
        products = response.items
        page = response.page
        pages = response.pages
    }
    fun details(id:Long) = runTask {
        selected = null
        val detail = call<Detail>("products/$id")
        selected = detail.product
        related = detail.recommendations
    }
    fun login(email:String,password:String) = runTask {
        token = call<Session>("login","POST",json.encodeToString(Credentials(email,password))).token
        reloadBasket()
        loggedIn = true
    }
    private suspend fun reloadBasket() {
        val snapshot = call<Snapshot>("basket/snapshot")
        basket = snapshot.basket
        savedProducts = snapshot.products.associateBy { it.id }
    }
    fun refresh() = runTask { reloadBasket() }
    fun save(next:Basket) = runTask {
        var proposed = next
        repeat(3) { attempt ->
            val base = basket
            try {
                basket = call<Basket>("basket","PUT",json.encodeToString(proposed))
                selected?.let { savedProducts = savedProducts + (it.id to it) }
                return@runTask
            } catch (e:StaleBasket) {
                reloadBasket()
                val merged = base.rebase(proposed,basket)
                if (merged == null || attempt == 2) {
                    error = "Cart changed on another device. Review the latest quantities and try again."
                    return@runTask
                }
                if (merged == basket) return@runTask
                proposed = merged
            }
        }
    }
    fun logout() {
        token = null
        loggedIn = false
        basket = Basket()
        savedProducts = emptyMap()
    }
    init { load(1) }
}
