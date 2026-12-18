import { editBasket } from '../../api';
import { MouseEvent } from 'react';
import { useFavoriteStore } from '../../store/favoriteStore';
import { FavoriteButtonProps } from './FavoriteButton.types';

/**
 * FavoriteButton component
 * Toggles a product between favorited and not favorited states.
 */
export default function FavoriteButton({ product }: FavoriteButtonProps) {
  const toggleFavorite = useFavoriteStore((state) => state.toggleFavorite);
  const isFavorite = useFavoriteStore((state) => state.isFavorite(product.id));

  /**
   * Toggles the current product in the global favorite store.
   */
  function handleToggleFavorite(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();

    editBasket(() => {
      if (useFavoriteStore.getState().isFavorite(product.id) === isFavorite)
        toggleFavorite(product);
    });
  }
  return (
    <button
      type="button"
      onClick={handleToggleFavorite}
      aria-pressed={isFavorite}
      aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      className={`absolute z-10 top-3 right-3 w-10 h-10 rounded-full flex items-center justify-center shadow-md transition-all duration-200 active:scale-90 ${
        isFavorite
          ? 'bg-red-500 text-white hover:bg-red-600'
          : 'bg-white text-gray-500 hover:text-red-500 hover:bg-gray-50'
      }`}
    >
      {isFavorite ? '♥' : '♡'}
    </button>
  );
}
