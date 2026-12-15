/**
 * Sort options available for product listing.
 */
import type { z } from 'zod';
import type { sortSchema } from '../../types';
export type SortOption = z.infer<typeof sortSchema>;

/**
 * Props for ProductFilters component.
 */
export interface ProductFiltersProps {
  categories: string[];
  selectedCategory: string;
  sortOption: SortOption;
  onCategoryChange: (category: string) => void;
  onSortChange: (sortOption: SortOption) => void;
  onResetFilters: () => void;
}
