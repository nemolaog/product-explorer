import { useState } from 'react';
import {
  Headphones,
  Watch,
  Speaker,
  Keyboard,
  Mouse,
  Shirt,
  Footprints,
  Backpack,
  Wallet,
  Glasses,
  Coffee,
  Lamp,
  Bed,
  Milk,
  BatteryCharging,
  Usb,
  Laptop,
  ShoppingBag,
  Package,
  type LucideIcon,
} from 'lucide-react';
import { Product } from '../types';
const symbols: Record<string, LucideIcon> = {
  Headphones,
  Watch,
  Speaker,
  Keyboard,
  Mouse,
  'T-Shirt': Shirt,
  Jacket: Shirt,
  Shoes: Footprints,
  Hoodie: Shirt,
  Backpack,
  Wallet,
  Sunglasses: Glasses,
  Mugs: Coffee,
  Lamp,
  Pillow: Bed,
  Bottle: Milk,
  Charger: BatteryCharging,
  'USB Hub': Usb,
  Stand: Laptop,
  Tote: ShoppingBag,
};
const themes = [
  'from-teal-50 to-teal-200 text-teal-900',
  'from-orange-50 to-orange-200 text-orange-950',
  'from-indigo-50 to-indigo-200 text-indigo-950',
  'from-amber-50 to-amber-200 text-amber-950',
];
export default function ProductImage({
  product,
  className,
}: {
  product: Product;
  className: string;
}) {
  const [failed, setFailed] = useState('');
  if (
    product.image !== failed &&
    !product.image.startsWith('https://picsum.photos/')
  )
    return (
      <img
        className={className + ' object-cover'}
        alt={product.title}
        src={product.image}
        loading="lazy"
        onError={() => setFailed(product.image)}
      />
    );
  const Icon = Object.prototype.hasOwnProperty.call(symbols, product.kind)
    ? symbols[product.kind]
    : Package;
  return (
    <div
      role="img"
      aria-label={product.kind}
      className={
        className +
        ' grid place-items-center bg-gradient-to-br ' +
        themes[(product.id - 1) % themes.length]
      }
    >
      <Icon
        className="w-2/5 h-2/5 drop-shadow-sm"
        strokeWidth={1.25}
        aria-hidden="true"
      />
    </div>
  );
}
