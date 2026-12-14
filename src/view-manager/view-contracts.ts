// View Contracts - Shared type definitions for view factories and variants
import { CubeSize, CubeView } from '@/cube/types';

/**
 * Descriptor for a single view variant
 */
export interface ViewVariant {
    /**
     * The unique type identifier for this variant (e.g., 'basic-front')
     */
    viewType: string;

    /**
     * The human-readable display title for this variant
     */
    title: string;

    /**
     * Default position and dimensions for this variant
     */
    defaultConfig: { x: number; y: number; width: number; height: number };
}

/**
 * Factory interface for creating cube view instances
 */
export interface ViewFactory {
    /**
     * Creates a new instance of the cube view
     * @param config - Optional configuration object for view initialization
     * @returns A new cube view instance
     */
    create(config?: any): CubeView;

    /**
     * Gets the unique type identifier for this view (for single-variant factories)
     * @returns The view type string (e.g., 'flat', 'circular')
     */
    getViewType(): string;

    /**
     * Gets the human-readable display title for this view (for single-variant factories)
     * @returns The display title for the view
     */
    getTitle(): string;

    /**
     * Gets the default configuration for positioning and sizing this view (for single-variant factories)
     * @returns Default position (x, y) and dimensions (width, height)
     */
    getDefaultConfig(): { x: number; y: number; width: number; height: number };

    /**
     * Optional: Gets the cube sizes this view supports.
     * Views that omit this are treated as supporting all sizes 2–7.
     * @returns Array of supported cube sizes
     */
    getSupportedSizes?(): CubeSize[];

    /**
     * Optional: Gets all variants this factory provides (for multi-variant factories)
     * If present, this takes precedence over getViewType/getTitle/getDefaultConfig
     * @returns Array of view variant descriptors
     */
    getVariants?(): ViewVariant[];
}
