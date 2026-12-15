import { Product } from '../types';

export const seedProducts: Product[] = [
  {
    id: 1,
    kind: 'Headphones',
    related: [3],
    attributes: [{ name: 'Noise cancellation', value: 'Active' }],
    title: 'Wireless Noise Cancelling Headphones',
    price: 89.99,
    description:
      'Premium wireless headphones with active noise cancellation and long battery life.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/20/300/300',
    rating: {
      rate: 4.5,
      count: 1234,
    },
  },
  {
    id: 2,
    kind: 'Watch',
    related: [17],
    attributes: [{ name: 'Tracking', value: 'Heart rate' }],
    title: 'Smart Fitness Watch',
    price: 129.99,
    description:
      'Track your workouts, heart rate, sleep quality, and daily activity with this smart watch.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/21/300/300',
    rating: {
      rate: 4.3,
      count: 856,
    },
  },
  {
    id: 3,
    kind: 'Speaker',
    related: [1],
    attributes: [{ name: 'Connection', value: 'Bluetooth' }],
    title: 'Portable Bluetooth Speaker',
    price: 49.99,
    description:
      'Compact Bluetooth speaker with clear sound, deep bass, and water-resistant design.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/22/300/300',
    rating: {
      rate: 4.6,
      count: 642,
    },
  },
  {
    id: 4,
    kind: 'Keyboard',
    related: [5],
    attributes: [{ name: 'Switches', value: 'Mechanical' }],
    title: 'Mechanical Gaming Keyboard',
    price: 74.99,
    description:
      'RGB mechanical keyboard with tactile switches, durable keycaps, and programmable shortcuts.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/23/300/300',
    rating: {
      rate: 4.7,
      count: 980,
    },
  },
  {
    id: 5,
    kind: 'Mouse',
    related: [4],
    attributes: [{ name: 'Connection', value: 'Wireless' }],
    title: 'Ergonomic Office Mouse',
    price: 34.99,
    description:
      'Comfortable wireless mouse designed for long work sessions and precise control.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/24/300/300',
    rating: {
      rate: 4.2,
      count: 421,
    },
  },
  {
    id: 6,
    kind: 'T-Shirt',
    related: [7],
    attributes: [{ name: 'Material', value: 'Cotton' }],
    title: 'Classic Cotton T-Shirt',
    price: 19.99,
    description:
      'Soft and breathable cotton t-shirt designed for everyday casual wear.',
    category: 'Clothing',
    image: 'https://picsum.photos/id/25/300/300',
    rating: {
      rate: 4.1,
      count: 312,
    },
  },
  {
    id: 7,
    kind: 'Jacket',
    related: [6],
    attributes: [{ name: 'Material', value: 'Denim' }],
    title: 'Slim Fit Denim Jacket',
    price: 59.99,
    description:
      'Modern denim jacket with a slim fit, durable stitching, and classic button design.',
    category: 'Clothing',
    image: 'https://picsum.photos/id/26/300/300',
    rating: {
      rate: 4.4,
      count: 276,
    },
  },
  {
    id: 8,
    kind: 'Shoes',
    related: [9],
    attributes: [{ name: 'Use', value: 'Running' }],
    title: 'Running Shoes',
    price: 84.99,
    description:
      'Lightweight running shoes with breathable mesh and cushioned soles for daily training.',
    category: 'Clothing',
    image: 'https://picsum.photos/id/27/300/300',
    rating: {
      rate: 4.6,
      count: 735,
    },
  },
  {
    id: 9,
    kind: 'Hoodie',
    related: [8],
    attributes: [{ name: 'Lining', value: 'Fleece' }],
    title: 'Winter Fleece Hoodie',
    price: 39.99,
    description:
      'Warm fleece hoodie with a relaxed fit, front pocket, and adjustable drawstring hood.',
    category: 'Clothing',
    image: 'https://picsum.photos/id/28/300/300',
    rating: {
      rate: 4.5,
      count: 512,
    },
  },
  {
    id: 10,
    kind: 'Backpack',
    related: [11],
    attributes: [{ name: 'Material', value: 'Leather' }],
    title: 'Leather Travel Backpack',
    price: 99.99,
    description:
      'Spacious leather backpack with laptop compartment, multiple pockets, and travel-ready design.',
    category: 'Accessories',
    image: 'https://picsum.photos/id/29/300/300',
    rating: {
      rate: 4.8,
      count: 389,
    },
  },
  {
    id: 11,
    kind: 'Wallet',
    related: [10],
    attributes: [{ name: 'Feature', value: 'RFID protection' }],
    title: 'Minimalist Wallet',
    price: 24.99,
    description:
      'Slim wallet with RFID protection and enough room for cards and cash.',
    category: 'Accessories',
    image: 'https://picsum.photos/id/30/300/300',
    rating: {
      rate: 4.3,
      count: 245,
    },
  },
  {
    id: 12,
    kind: 'Sunglasses',
    related: [20],
    attributes: [{ name: 'Lenses', value: 'Polarized' }],
    title: 'Polarized Sunglasses',
    price: 44.99,
    description:
      'Stylish polarized sunglasses that reduce glare and provide UV protection.',
    category: 'Accessories',
    image: 'https://picsum.photos/id/31/300/300',
    rating: {
      rate: 4.4,
      count: 354,
    },
  },
  {
    id: 13,
    kind: 'Mugs',
    related: [16],
    attributes: [{ name: 'Material', value: 'Ceramic' }],
    title: 'Ceramic Coffee Mug Set',
    price: 29.99,
    description:
      'Set of four ceramic coffee mugs with a clean modern design for home or office use.',
    category: 'Home',
    image: 'https://picsum.photos/id/32/300/300',
    rating: {
      rate: 4.2,
      count: 198,
    },
  },
  {
    id: 14,
    kind: 'Lamp',
    related: [19],
    attributes: [{ name: 'Light', value: 'LED' }],
    title: 'LED Desk Lamp',
    price: 39.99,
    description:
      'Adjustable LED desk lamp with multiple brightness levels and eye-friendly lighting.',
    category: 'Home',
    image: 'https://picsum.photos/id/33/300/300',
    rating: {
      rate: 4.6,
      count: 467,
    },
  },
  {
    id: 15,
    kind: 'Pillow',
    related: [14],
    attributes: [{ name: 'Fill', value: 'Memory foam' }],
    title: 'Memory Foam Pillow',
    price: 54.99,
    description:
      'Supportive memory foam pillow designed to improve sleep comfort and neck alignment.',
    category: 'Home',
    image: 'https://picsum.photos/id/34/300/300',
    rating: {
      rate: 4.7,
      count: 603,
    },
  },
  {
    id: 16,
    kind: 'Bottle',
    related: [13],
    attributes: [{ name: 'Material', value: 'Stainless steel' }],
    title: 'Stainless Steel Water Bottle',
    price: 22.99,
    description:
      'Insulated stainless steel bottle that keeps drinks cold or hot for hours.',
    category: 'Home',
    image: 'https://picsum.photos/id/35/300/300',
    rating: {
      rate: 4.5,
      count: 721,
    },
  },
  {
    id: 17,
    kind: 'Charger',
    related: [2],
    attributes: [{ name: 'Charging', value: 'Wireless' }],
    title: 'Wireless Charging Pad',
    price: 27.99,
    description:
      'Fast wireless charging pad compatible with modern smartphones and earbuds.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/36/300/300',
    rating: {
      rate: 4.1,
      count: 288,
    },
  },
  {
    id: 18,
    kind: 'USB Hub',
    related: [19],
    attributes: [{ name: 'Connector', value: 'USB-C' }],
    title: 'USB-C Hub Adapter',
    price: 45.99,
    description:
      'Multi-port USB-C hub with HDMI, USB, SD card reader, and fast data transfer support.',
    category: 'Electronics',
    image: 'https://picsum.photos/id/37/300/300',
    rating: {
      rate: 4.4,
      count: 532,
    },
  },
  {
    id: 19,
    kind: 'Stand',
    related: [18],
    attributes: [{ name: 'Height', value: 'Adjustable' }],
    title: 'Adjustable Laptop Stand',
    price: 38.99,
    description:
      'Foldable aluminum laptop stand designed to improve posture and airflow.',
    category: 'Home',
    image: 'https://picsum.photos/id/38/300/300',
    rating: {
      rate: 4.6,
      count: 449,
    },
  },
  {
    id: 20,
    kind: 'Tote',
    related: [12],
    attributes: [{ name: 'Material', value: 'Canvas' }],
    title: 'Canvas Tote Bag',
    price: 16.99,
    description:
      'Durable canvas tote bag for shopping, commuting, school, or everyday use.',
    category: 'Accessories',
    image: 'https://picsum.photos/id/39/300/300',
    rating: {
      rate: 4.0,
      count: 167,
    },
  },
];
