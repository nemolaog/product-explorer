import Foundation
import SwiftUI

struct Product: Codable, Identifiable {
    let id: Int
    let title, description, image: String
    let price: Double
}
struct Page: Decodable { let items: [Product]; let page, pages: Int }
struct Detail: Decodable { let product: Product }
struct Session: Decodable { let token: String }
struct Line: Codable, Identifiable, Equatable { let id: Int; var quantity: Int }
struct Basket: Codable, Equatable {
    var cart: [Line] = []
    var favorites: [Int] = []
    mutating func toggle(_ id: Int) {
        if favorites.contains(id) { favorites.removeAll { $0 == id } }
        else { favorites.append(id) }
    }
    mutating func adjust(_ id: Int, by delta: Int) {
        let n = min(99, (cart.first { $0.id == id }?.quantity ?? 0) + delta)
        cart.removeAll { $0.id == id }
        if n > 0 { cart.append(Line(id: id, quantity: n)) }
    }
}

@MainActor final class Store: ObservableObject {
    @Published var page = Page(items: [], page: 1, pages: 1)
    @Published var basket = Basket()
    @Published var signedIn = false
    @Published var error = ""
    @Published var busy = false
    private var token: String?
    private let base = "http://localhost:3000/api/"

    func request<T: Decodable>(_ path: String, method: String = "GET", body: Data? = nil) async throws -> T {
        guard let url = URL(string: base + path) else { throw URLError(.badURL) }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.httpBody = body
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token { req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization") }
        let (data, response) = try await URLSession.shared.data(for: req)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode)
        else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(T.self, from: data)
    }
    func run(_ action: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true
        error = ""
        Task {
            defer { busy = false }
            do { try await action() }
            catch { self.error = error.localizedDescription }
        }
    }
    func load(_ n: Int) {
        run { self.page = try await self.request("products?page=\(n)") }
    }
    func login(_ email: String, _ password: String) {
        run {
            let data = try JSONEncoder().encode(["email": email, "password": password])
            let session: Session = try await self.request("login", method: "POST", body: data)
            self.token = session.token
            self.basket = try await self.request("basket")
            self.signedIn = true
        }
    }
    func change(_ edit: (inout Basket) -> Void) {
        var next = basket
        edit(&next)
        run {
            self.basket = try await self.request("basket", method: "PUT", body: JSONEncoder().encode(next))
        }
    }
    func logout() { token = nil; basket = Basket(); signedIn = false }
}
