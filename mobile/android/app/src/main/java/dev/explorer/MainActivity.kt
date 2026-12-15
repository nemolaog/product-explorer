package dev.explorer

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.*
import coil.compose.AsyncImage
import java.util.Locale
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color

private fun money(cents:Long) = String.format(Locale.US,"USD %.2f", cents / 100.0)

@Composable private fun Artwork(p:Product, modifier:Modifier) {
    if (p.image.startsWith("https://picsum.photos/")) {
        Surface(modifier, shape=MaterialTheme.shapes.medium, color=Color(0xffd0f4ec)) {
            Box(contentAlignment=Alignment.Center) {
                Text(p.kind.take(2).uppercase(), style=MaterialTheme.typography.titleLarge, color=Color(0xff134e4a))
            }
        }
    } else AsyncImage(p.image,p.title,modifier)
}

class MainActivity: ComponentActivity() {
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle=SystemBarStyle.light(0,0))
        setContent {
            MaterialTheme(colorScheme=lightColorScheme(primary=Color(0xff115e59))) {
                Surface(Modifier.fillMaxSize(),color=Color(0xfff4f7f9)) { Shop() }
            }
        }
    }
}

@Composable fun Shop(vm:Explorer = viewModel()) {
    val nav = rememberNavController()
    fun open(id:Long) {
        vm.details(id)
        nav.navigate("detail") { launchSingleTop = true }
    }
    Column(Modifier.safeDrawingPadding().padding(12.dp)) {
        Row {
            TextButton(onClick={ nav.popBackStack("catalog",false); vm.load(vm.page) }) { Text("Products") }
            TextButton(enabled=!vm.busy,onClick={
                if(vm.loggedIn) vm.refresh()
                nav.navigate("account") { launchSingleTop = true }
            }) {
                Text(if (vm.loggedIn) "Favorites & cart" else "Sign in")
            }
        }
        if (vm.busy) LinearProgressIndicator()
        if (vm.error.isNotBlank()) Text(vm.error,color=MaterialTheme.colorScheme.error)
        NavHost(nav,startDestination="catalog") {
            composable("catalog") {
                var search by rememberSaveable { mutableStateOf(vm.query) }
                val focus=LocalFocusManager.current
                LazyColumn {
                    item {
                        Text("Product Explorer",style=MaterialTheme.typography.headlineMedium,fontWeight=FontWeight.Bold)
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            OutlinedTextField(search,{ if(it.length<=100) search=it },modifier=Modifier.weight(1f),
                                label={Text("Search products")},singleLine=true)
                            TextButton(onClick={focus.clearFocus();vm.load(1,search)},enabled=!vm.busy) { Text("Search") }
                        }
                        if(vm.products.isEmpty() && !vm.busy) Text("No products found")
                        Text("Page ${vm.page} of ${vm.pages}",modifier=Modifier.padding(vertical=10.dp))
                    }
                    items(vm.products,key={it.id}) { p ->
                        ListItem(headlineContent={ Text(p.title) },
                            supportingContent={ Text(money(p.cents)) },
                            leadingContent={ Artwork(p,Modifier.size(60.dp)) },
                            trailingContent={ TextButton(onClick={open(p.id)},enabled=!vm.busy) { Text("View") } })
                    }
                    item {
                        Row {
                            TextButton(enabled=vm.page>1 && !vm.busy,onClick={vm.load(vm.page-1)}) { Text("Previous") }
                            TextButton(enabled=vm.page<vm.pages && !vm.busy,onClick={vm.load(vm.page+1)}) { Text("Next") }
                        }
                    }
                }
            }
            composable("detail") {
                vm.selected?.let { p ->
                    LazyColumn {
                        item {
                            Artwork(p,Modifier.fillMaxWidth().height(150.dp))
                            Text("${p.category} / ${p.kind}")
                            Text(p.title,style=MaterialTheme.typography.headlineSmall)
                            Text(money(p.cents))
                            Text(p.description)
                            p.attributes.forEach { Text("${it.name}: ${it.value}") }
                            if(vm.loggedIn) {
                                Button(enabled=!vm.busy,onClick={vm.save(vm.basket.toggle(p.id))}) {
                                    Text(if(p.id in vm.basket.favorites) "Unsave" else "Save")
                                }
                                Button(enabled=!vm.busy,onClick={vm.save(vm.basket.adjust(p.id,1))}) { Text("Add to cart") }
                            } else TextButton(onClick={nav.navigate("account")}) { Text("Sign in to save") }
                            if(vm.related.isNotEmpty()) Text("Related products",style=MaterialTheme.typography.titleLarge)
                        }
                        items(vm.related) { other ->
                            TextButton(onClick={open(other.id)}, enabled=!vm.busy) { Text(other.title) }
                        }
                    }
                }
            }
            composable("account") {
                if (!vm.loggedIn) {
                    var email by remember { mutableStateOf("") }
                    var password by remember { mutableStateOf("") }
                    Column {
                        OutlinedTextField(email,{email=it},label={Text("Email")},singleLine=true)
                        OutlinedTextField(password,{password=it},label={Text("Password")},
                            visualTransformation=PasswordVisualTransformation(),singleLine=true)
                        Button(onClick={vm.login(email.trim(),password)},enabled=!vm.busy) { Text("Continue") }
                    }
                } else LazyColumn(verticalArrangement=Arrangement.spacedBy(12.dp)) {
                    item {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Text("Saved items",Modifier.weight(1f),style=MaterialTheme.typography.headlineMedium,fontWeight=FontWeight.Bold)
                            OutlinedButton(onClick={vm.refresh()},enabled=!vm.busy) { Text("Refresh") }
                        }
                        Text("Favorites",Modifier.padding(top=20.dp),style=MaterialTheme.typography.titleLarge)
                        if(vm.basket.favorites.isEmpty()) Text("No favorites yet")
                    }
                    items(vm.basket.favorites) { id ->
                        Card(colors=CardDefaults.cardColors(containerColor=Color.White)) {
                        Row(Modifier.padding(12.dp),verticalAlignment=Alignment.CenterVertically) {
                            vm.savedProducts[id]?.let { Artwork(it,Modifier.size(50.dp)) }
                            TextButton(modifier=Modifier.weight(1f),onClick={open(id)},enabled=!vm.busy && id in vm.savedProducts) { Text(vm.savedProducts[id]?.title ?: "Unavailable") }
                            TextButton(onClick={vm.save(vm.basket.toggle(id))},enabled=!vm.busy) { Text("Remove") }
                        }
                        }
                    }
                    item {
                        Text("Cart",style=MaterialTheme.typography.titleLarge)
                        if(vm.basket.cart.isEmpty()) Text("Your cart is empty")
                    }
                    items(vm.basket.cart) { line ->
                        Card(colors=CardDefaults.cardColors(containerColor=Color.White)) {
                        Column(Modifier.padding(14.dp)) {
                            val p = vm.savedProducts[line.id]
                            Row(verticalAlignment=Alignment.CenterVertically) {
                                if(p!=null) Artwork(p,Modifier.size(50.dp))
                                TextButton(modifier=Modifier.weight(1f),onClick={open(line.id)},enabled=!vm.busy && p!=null) {
                                    Text(p?.title ?: "Unavailable")
                                }
                            }
                            Row(verticalAlignment=Alignment.CenterVertically) {
                                Text(p?.let { money(it.cents*line.quantity) } ?: "Remove item",Modifier.weight(1f))
                                OutlinedButton(enabled=!vm.busy,onClick={vm.save(vm.basket.adjust(line.id,-1))}) { Text("−") }
                                Text(line.quantity.toString(), Modifier.padding(horizontal=12.dp))
                                OutlinedButton(enabled=!vm.busy && p!=null && line.quantity<99,onClick={vm.save(vm.basket.adjust(line.id,1))}) { Text("+") }
                            }
                        }
                        }
                    }
                    item {
                        Surface(color=Color(0xff103b3a),shape=MaterialTheme.shapes.large,modifier=Modifier.fillMaxWidth()) {
                            Text(vm.subtotal?.let { "Subtotal: ${money(it)}" } ?: "Remove unavailable products",
                                Modifier.padding(20.dp),color=Color.White,style=MaterialTheme.typography.titleMedium)
                        }
                        TextButton(onClick={vm.logout()},enabled=!vm.busy) { Text("Sign out") }
                    }
                }
            }
        }
    }
}
