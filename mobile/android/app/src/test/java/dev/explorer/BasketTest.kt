package dev.explorer

import org.junit.Assert.*
import org.junit.Test

class BasketTest {
    @Test fun subtotalUsesIntegerCentsAndRejectsMissingProducts() {
        val item = Product(1,"Headphones","Demo",89.99,"","Electronics","Audio",emptyList())
        val basket = Basket().adjust(1,2)
        assertEquals(17998L,basket.subtotal(mapOf(1L to item)))
        assertNull(basket.subtotal(emptyMap()))
    }
    @Test fun changingOneItemPreservesOtherItemsAndFavorites() {
        val basket = Basket().toggle(3).adjust(2,1).adjust(1,2).adjust(2,-1)
        assertEquals(listOf(Line(1,2)),basket.cart)
        assertEquals(listOf(3L),basket.favorites)
    }
    @Test fun togglesAndRemoves() {
        assertEquals(Basket(), Basket().toggle(2).toggle(2))
        assertEquals(Basket(), Basket().adjust(2,1).adjust(2,-1))
        assertEquals(99, Basket().adjust(4,100).cart.single().quantity)
    }
}
