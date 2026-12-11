export const HERO_IMAGE = '/images/hero-feast.jpg';

const RESTAURANT_IMAGES_BY_NAME = {
  'Indiranagar Spice Route': '/images/restaurants/indiranagar-spice-route.jpg',
  'Koramangala Biryani House': '/images/restaurants/koramangala-biryani-house.jpg',
  'Jayanagar Tiffin Room': '/images/restaurants/jayanagar-tiffin-room.jpg',
  'Malleshwaram Heritage Kitchen': '/images/restaurants/malleshwaram-heritage-kitchen.jpg',
  'HSR Bowl & Tandoor': '/images/restaurants/hsr-bowl-and-tandoor.jpg',
  'Whitefield Wok & Dimsum': '/images/restaurants/whitefield-wok-and-dimsum.jpg',
};

const CATEGORY_FALLBACKS = {
  Desserts: '/images/categories/desserts.jpg',
  Beverages: '/images/categories/beverages.jpg',
};

export function getRestaurantImage(restaurantName) {
  return RESTAURANT_IMAGES_BY_NAME[restaurantName] || HERO_IMAGE;
}

export function getDishImage(dish, restaurantName) {
  if (dish?.category && CATEGORY_FALLBACKS[dish.category]) {
    return CATEGORY_FALLBACKS[dish.category];
  }
  return getRestaurantImage(restaurantName);
}
