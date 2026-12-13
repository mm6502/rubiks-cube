import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CubeSize, SUPPORTED_SIZES, isSupportedSize } from '@/cube/types';
import { LogLevel, logger } from '@/diagnostics/logger';
import {
    createView,
    getAvailableViews,
    getViewDefaultConfig,
    getViewTitle,
    viewSupportsSize,
} from '@/view-manager/view-registry';
import { loadedSizes } from '@/views/circular/svg-loader';

beforeAll(() => {
    // Suppress logs during tests.
    logger.setLogLevel(LogLevel.NONE);
});

afterAll(() => {
    // Restore log level after tests.
    logger.setLogLevel(LogLevel.WARN);
});

describe('ViewRegistry', () => {
    it('should discover all view types at build time', () => {
        // Act
        const availableViews = getAvailableViews();

        // Assert
        expect(availableViews).toContain('basic-front');
        expect(availableViews).toContain('basic-back');
        expect(availableViews).toContain('flat');
        expect(availableViews).toContain('circular');
    });

    it('should create views for all discovered types', () => {
        // Arrange
        const availableViews = getAvailableViews();

        // Act & Assert
        for (const viewType of availableViews) {
            const view = createView(viewType);
            expect(view).toBeDefined();
            expect(view?.getViewType()).toBe(viewType);
        }
    });

    it('should return correct titles for all views', () => {
        // Act & Assert
        expect(getViewTitle('basic-front')).toBe('Basic (Front)');
        expect(getViewTitle('basic-back')).toBe('Basic (Back)');
        expect(getViewTitle('flat')).toBe('Flat View');
        expect(getViewTitle('circular')).toBe('Circular View');
    });

    it('should return default configs for all views', () => {
        // Arrange
        const availableViews = getAvailableViews();

        // Act & Assert
        for (const viewType of availableViews) {
            const config = getViewDefaultConfig(viewType);
            expect(config).toHaveProperty('x');
            expect(config).toHaveProperty('y');
            expect(config).toHaveProperty('width');
            expect(config).toHaveProperty('height');
            expect(typeof config.x).toBe('number');
            expect(typeof config.y).toBe('number');
            expect(typeof config.width).toBe('number');
            expect(typeof config.height).toBe('number');
        }
    });

    it('should handle unknown view types gracefully', () => {
        // Act
        const view = createView('unknown-view');

        // Assert
        expect(view).toBeUndefined();
    });

    it('circular view supports exactly the sizes the loader can serve', () => {
        // The Circular view is SVG-per-N, but assets are optional: the loader serves a
        // committed `view-<n>.svg` when present and otherwise generates markup on demand from
        // parameters.json. So support is defined by loader capability, not by whether a file
        // was committed.
        for (const size of loadedSizes()) {
            // loadedSizes() reports plain numbers; the registry only accepts
            // supported sizes, so narrow through the shared runtime guard.
            if (!isSupportedSize(size)) continue;
            expect(viewSupportsSize('circular', size)).toBe(true);
        }
        // 99 is not a supported size, so no view can support it. The cast
        // simulates an untrusted value crossing the boundary; the registry
        // must still reject it at runtime.
        expect(viewSupportsSize('circular', 99 as CubeSize)).toBe(false);
    });

    it('basic, flat, and moves support all sizes 2-7', () => {
        for (const viewType of ['basic-front', 'basic-back', 'flat', 'moves']) {
            for (const size of SUPPORTED_SIZES) {
                expect(viewSupportsSize(viewType, size)).toBe(true);
            }
        }
    });

    it('unknown view types are treated as supporting all sizes', () => {
        expect(viewSupportsSize('unknown-view', 2)).toBe(true);
        expect(viewSupportsSize('unknown-view', 7)).toBe(true);
    });
});
