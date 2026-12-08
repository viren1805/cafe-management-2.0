export type MenuCategory = "Coffee & tea" | "Small plates" | "From the kitchen" | "Something sweet";

export type MenuItem = {
  id: string;
  name: string;
  description: string;
  category: MenuCategory;
  price: number;
  emoji: string;
  label: string;
};

export const menu: MenuItem[] = [
  {
    id: "masala-chai",
    name: "Masala chai",
    description: "Slow-brewed tea with warming spices",
    category: "Coffee & tea",
    price: 70,
    emoji: "🍵",
    label: "A little comfort",
  },
  {
    id: "cold-coffee",
    name: "Cold coffee",
    description: "Rich espresso, chilled milk, a little sweetness",
    category: "Coffee & tea",
    price: 150,
    emoji: "🧋",
    label: "Cafe favourite",
  },
  {
    id: "cappuccino",
    name: "Cappuccino",
    description: "Double espresso with soft, silky foam",
    category: "Coffee & tea",
    price: 140,
    emoji: "☕",
    label: "Made with espresso",
  },
  {
    id: "peri-peri-fries",
    name: "Peri peri fries",
    description: "Golden fries tossed in our house spice",
    category: "Small plates",
    price: 160,
    emoji: "🍟",
    label: "A little kick",
  },
  {
    id: "garlic-bread",
    name: "Cheesy garlic bread",
    description: "Toasted bread, garlic butter, melted cheese",
    category: "Small plates",
    price: 180,
    emoji: "🥖",
    label: "Made for sharing",
  },
  {
    id: "paneer-sandwich",
    name: "Paneer tikka sandwich",
    description: "Smoky paneer, crunchy greens, mint chutney",
    category: "From the kitchen",
    price: 220,
    emoji: "🥪",
    label: "Guest favourite",
  },
  {
    id: "margherita-pizza",
    name: "Margherita pizza",
    description: "Tomato, mozzarella, fresh basil",
    category: "From the kitchen",
    price: 320,
    emoji: "🍕",
    label: "Fresh from the oven",
  },
  {
    id: "chocolate-brownie",
    name: "Chocolate brownie",
    description: "Warm, fudgy and just the right amount of rich",
    category: "Something sweet",
    price: 150,
    emoji: "🍫",
    label: "A sweet finish",
  },
];

export const categories: Array<"Everything" | MenuCategory> = [
  "Everything",
  "Coffee & tea",
  "Small plates",
  "From the kitchen",
  "Something sweet",
];

export function formatPrice(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}
