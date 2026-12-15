import XCTest
@testable import Explorer

final class BasketTests: XCTestCase {
    func testQuantityAndFavorites() {
        var basket = Basket()
        basket.toggle(3)
        basket.toggle(3)
        basket.adjust(4, by: 100)
        XCTAssertEqual(basket.cart.first?.quantity, 99)
        basket.adjust(4, by: -99)
        XCTAssertEqual(basket, Basket())
    }
}
