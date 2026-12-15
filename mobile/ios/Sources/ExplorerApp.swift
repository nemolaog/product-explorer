import SwiftUI

@main struct ExplorerApp: App {
    @StateObject private var store = Store()
    var body: some Scene {
        WindowGroup {
            TabView {
                NavigationStack {
                    List {
                        ForEach(store.page.items) { p in
                            NavigationLink { Details(id: p.id) } label: {
                                HStack {
                                    AsyncImage(url: URL(string: p.image)) { image in
                                        image.resizable().scaledToFill()
                                    } placeholder: { Color.secondary }
                                    .frame(width: 60, height: 60).clipped()
                                    VStack(alignment: .leading) {
                                        Text(p.title)
                                        Text(p.price, format: .currency(code: "USD"))
                                    }
                                }
                            }
                        }
                        Button("Previous") { store.load(store.page.page - 1) }.disabled(store.page.page <= 1)
                        Button("Next") { store.load(store.page.page + 1) }.disabled(store.page.page >= store.page.pages)
                    }.navigationTitle("Products").toolbar {
                        Button("Reload") { store.load(store.page.page) }
                    }
                }.tabItem { Label("Products", systemImage: "square.grid.2x2") }
                NavigationStack { Account() }.tabItem { Label("Account", systemImage: "person") }
            }
            .environmentObject(store)
            .task { store.load(1) }
            .disabled(store.busy)
            .overlay { if store.busy { ProgressView() } }
            .safeAreaInset(edge: .top) {
                if !store.error.isEmpty { Text(store.error).foregroundStyle(.red) }
            }
        }
    }
}

struct Details: View {
    @EnvironmentObject var store: Store
    let id: Int
    @State private var product: Product?
    var body: some View {
        List {
            if let p = product {
                Text(p.title).font(.title)
                Text(p.price, format: .currency(code: "USD"))
                Text(p.description)
                if store.signedIn {
                    Button(store.basket.favorites.contains(id) ? "Unsave" : "Save") {
                        store.change { $0.toggle(id) }
                    }
                    Button("Add to cart") { store.change { $0.adjust(id, by: 1) } }
                } else { Text("Sign in from Account to save products.") }
            }
        }.task(id: id) {
            do {
                let detail: Detail = try await store.request("products/\(id)")
                product = detail.product
            } catch { store.error = error.localizedDescription }
        }
    }
}

struct Account: View {
    @EnvironmentObject var store: Store
    @State private var email = ""
    @State private var password = ""
    var body: some View {
        Form {
            if store.signedIn {
                Section("Favorites") {
                    ForEach(store.basket.favorites, id: \.self) { id in
                        NavigationLink("Product #\(id)") { Details(id: id) }
                    }
                }
                Section("Cart") {
                    ForEach(store.basket.cart) { line in
                        Stepper("Product #\(line.id) × \(line.quantity)") {
                            store.change { $0.adjust(line.id, by: 1) }
                        } onDecrement: {
                            store.change { $0.adjust(line.id, by: -1) }
                        }
                    }
                }
                Button("Sign out") { store.logout() }
            } else {
                TextField("Email", text: $email).textInputAutocapitalization(.never)
                SecureField("Password", text: $password)
                Button("Sign in") { store.login(email, password); password = "" }
            }
        }.navigationTitle("Account")
    }
}
