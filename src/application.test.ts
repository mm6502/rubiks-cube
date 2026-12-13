// @vitest-environment jsdom
// Application unit tests
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { Application } from './application';
import { MoveHistory } from './cube/core/move-history';
import { StateManager } from './cube/core/state-manager';
import { StatePersistence } from './cube/core/state-persistence';
import { LogLevel, logger } from './diagnostics/logger';

// Mock StatePersistence before importing Application
vi.mock('./cube/core/state-persistence', () => ({
    StatePersistence: {
        loadState: vi.fn(),
        stringToState: vi.fn(),
        saveState: vi.fn(),
        clearState: vi.fn(),
        downloadState: vi.fn(),
        uploadState: vi.fn(),
        loadLastSize: vi.fn(),
        saveLastSize: vi.fn(),
    },
}));

beforeAll(() => {
    // Suppress logs during tests.
    logger.setLogLevel(LogLevel.NONE);
});

afterAll(() => {
    // Restore log level after tests.
    logger.setLogLevel(LogLevel.WARN);
});

describe('Application', () => {
    let app: Application;

    beforeEach(() => {
        // Set up basic DOM for all tests
        document.body.innerHTML = `
            <div id="app">
                <div id="visualizations"></div>
            </div>
        `;
        app = new Application();
    });

    describe('initialization', () => {
        it('should create an application instance', () => {
            // Arrange
            // Act
            const app = new Application();

            // Assert
            expect(app).toBeInstanceOf(Application);
        });

        it('should initialize without errors', () => {
            // Act
            // Assert
            expect(() => app.initialize()).not.toThrow();
        });

        it('uses native <details> and optionally persists open state when data-persist is present', () => {
            // Arrange - use native <details> markup for control sections; opt-in persistence on first
            document.body.innerHTML = `
                <div id="app">
                    <div class="controls">
                        <details class="control-section" data-persist open>
                            <summary><h2>First</h2></summary>
                            <div class="content">first content</div>
                        </details>
                        <details class="control-section" open>
                            <summary><h2>Second</h2></summary>
                            <div class="content">second content</div>
                        </details>
                    </div>
                    <div id="visualizations"></div>
                </div>
            `;

            // Pre-populate saved state to verify restore behavior
            localStorage.setItem('controls.visibility.open:first', 'false');

            const app = new Application();

            // Act
            app.initialize();

            // Assert - legacy JS toggles should NOT be present
            const toggles = document.querySelectorAll('.controls .section-toggle');
            expect(toggles.length).toBe(0);

            // Native <details> elements should exist
            const detailsEls = document.querySelectorAll('.controls .control-section');
            expect(detailsEls.length).toBe(2);

            const first = detailsEls[0] as HTMLDetailsElement;
            // restored from localStorage (was set to false above)
            expect(first.open).toBe(false);

            // Simulate opening by user and ensure persistence updates
            first.open = true;
            first.dispatchEvent(new Event('toggle'));
            expect(localStorage.getItem('controls.visibility.open:first')).toBe('true');

            const controlsEl = document.querySelector('.controls') as HTMLElement;
            expect(controlsEl).toBeTruthy();
        });

        it('should handle global keydown events and delegate to ViewManager', () => {
            // Arrange
            app.initialize();
            const viewManager = (app as any).viewManager;
            const handleKeyUpSpy = vi.spyOn(viewManager, 'handleKeyUp');

            // Act - simulate keydown event
            const event = new KeyboardEvent('keyup', { key: 'ArrowUp' });
            document.dispatchEvent(event);

            // Assert
            expect(handleKeyUpSpy).toHaveBeenCalledWith(event);
        });
    });

    // ─── The reported defect, end to end ─────────────────────────────────────

    describe('arrow keys do not change cube size while a view is in use', () => {
        /** The real controls structure, so `.size-options` sits outside any view. */
        function realControlsDom(): void {
            document.body.innerHTML = `
                <div id="app">
                    <div class="controls">
                        <details class="control-section" data-persist open>
                            <div class="control-section-body">
                                <div class="size-options" role="radiogroup"></div>
                            </div>
                        </details>
                    </div>
                    <div class="visualizations" id="visualizations"></div>
                </div>
            `;
        }

        /**
         * Opens a view through the real lifecycle path and returns the panel
         * element plus the content element the view actually receives.
         *
         * The distinction matters: the view's container is the `view-content`
         * element, and the `.view-panel` is its *ancestor*. A pointer-down
         * dispatched on the ancestor does not reach a listener on the content
         * (events bubble up, not down), so contacting "the view" must target the
         * content element.
         */
        function openView(
            application: Application,
            viewType: string
        ): { panel: HTMLElement; content: HTMLElement } {
            const lifecycle = (application as any).viewManager?.viewLifecycleManager;
            if (lifecycle) {
                lifecycle.showView(viewType);
            }
            const panel = document.querySelector<HTMLElement>(`[data-view-panel="${viewType}"]`);
            const content = panel?.querySelector<HTMLElement>('[data-view-content]') ?? null;
            expect(panel).not.toBeNull();
            expect(content).not.toBeNull();
            return { panel: panel!, content: content! };
        }

        it('keeps the size unchanged when an arrow key arrives with the view focused (AE8/AE9)', () => {
            // Arrange — the reported sequence: the user has the size control
            // focused, then contacts the view, then presses an arrow key.
            realControlsDom();
            const application = new Application();
            application.initialize();
            (StatePersistence.saveState as any).mockReturnValue(true);

            const sizeBefore = application.getCurrentSize();
            const { content } = openView(application, 'basic-front');

            // Contact the view: this is what claims focus (U4) and reports the
            // interaction (U5).
            content.dispatchEvent(
                new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
            );
            expect(document.activeElement).toBe(content);

            // Act — the key that previously resized the cube.
            const down = new KeyboardEvent('keydown', {
                key: 'ArrowRight',
                bubbles: true,
                cancelable: true,
            });
            document.dispatchEvent(down);

            // Assert — the view acted, the cube size did not change.
            expect(application.getCurrentSize()).toBe(sizeBefore);
        });

        it('leaves the size control responsive when it holds focus (AE8)', () => {
            // Arrange — the reverse order: the user returns to the size control.
            realControlsDom();
            const application = new Application();
            application.initialize();
            (StatePersistence.saveState as any).mockReturnValue(true);
            openView(application, 'basic-front');

            const radio = document.querySelector<HTMLInputElement>('.size-options input');
            expect(radio).not.toBeNull();
            radio!.focus();
            expect(document.activeElement).toBe(radio);

            const viewManager = (application as any).viewManager;
            const stackTop = viewManager.getActiveViewId();

            // Act
            const handled = viewManager.handleKeyDown(
                new KeyboardEvent('keydown', { key: 'ArrowRight' })
            );

            // Assert — the stack still points somewhere, but no view is delegated
            // to, so the radio group's own handler stays in charge.
            expect(handled).toBe(false);
            if (stackTop) {
                const staleView = viewManager['activeViews'].get(stackTop);
                expect(staleView).toBeTruthy();
            }
        });
    });

    describe('event handlers', () => {
        beforeEach(() => {
            app.initialize();
        });

        describe('resetCube', () => {
            it('should reset controller and update views', () => {
                // Arrange
                const controllerResetSpy = vi.spyOn((app as any).controller, 'reset');
                const viewManagerUpdateSpy = vi.spyOn((app as any).viewManager, 'updateViews');

                // Act
                (app as any).resetCube();

                // Assert
                expect(controllerResetSpy).toHaveBeenCalled();
                expect(viewManagerUpdateSpy).toHaveBeenCalledWith(undefined);
            });
        });

        describe('scrambleCube', () => {
            it('should scramble controller and update views', () => {
                // Arrange
                const controllerScrambleSpy = vi.spyOn((app as any).controller, 'scramble');
                const viewManagerUpdateSpy = vi.spyOn((app as any).viewManager, 'updateViews');

                // Act
                (app as any).scrambleCube();

                // Assert
                expect(controllerScrambleSpy).toHaveBeenCalled();
                expect(viewManagerUpdateSpy).toHaveBeenCalledWith(undefined);
            });
        });

        describe('clearStorage', () => {
            it('should delegate to viewManager, clear details persistence and saved cube state', () => {
                const clearStateSpy = vi.spyOn(StatePersistence, 'clearState');
                const clearViewSpy = vi.spyOn((app as any).viewManager, 'clearViewStorage');

                // add a details persistence key that should be removed
                localStorage.setItem('controls.visibility.open:first', 'true');

                // Act
                (app as any).clearStorage();

                // Assert
                expect(clearViewSpy).toHaveBeenCalled();
                expect(localStorage.getItem('controls.visibility.open:first')).toBeNull();
                expect(clearStateSpy).toHaveBeenCalled();
            });
        });

        describe('exportState', () => {
            it('should export state and download it', () => {
                // Arrange
                const downloadSpy = vi.spyOn(StatePersistence, 'downloadState');
                const controllerExportSpy = vi.spyOn((app as any).controller, 'exportState');
                const stateManager = new StateManager(3);
                const moveHistory = new MoveHistory(['U', 'R']);
                const mockExported = { state: stateManager.getCurrentState(), moveHistory };
                controllerExportSpy.mockReturnValue(mockExported);

                // Act
                (app as any).exportState();

                // Assert
                expect(controllerExportSpy).toHaveBeenCalled();
                expect(downloadSpy).toHaveBeenCalledWith(mockExported.state, moveHistory);
            });
        });

        describe('importState', () => {
            beforeEach(() => {
                vi.restoreAllMocks();
            });

            it('should import state successfully', async () => {
                // Arrange
                const uploadSpy = vi.spyOn(StatePersistence, 'uploadState');
                const controllerImportSpy = vi.spyOn((app as any).controller, 'importState');
                const viewManagerUpdateSpy = vi.spyOn((app as any).viewManager, 'updateViews');
                const stateManager = new StateManager(3);
                const moveHistory = new MoveHistory(['U']);
                const mockResult = { state: stateManager.getCurrentState(), moveHistory };
                uploadSpy.mockResolvedValue(mockResult);
                const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

                // Act
                await (app as any).importState();

                // Assert
                expect(uploadSpy).toHaveBeenCalled();
                expect(controllerImportSpy).toHaveBeenCalledWith(
                    mockResult.state,
                    mockResult.moveHistory
                );
                expect(viewManagerUpdateSpy).toHaveBeenCalledWith(undefined);
                expect(alertSpy).toHaveBeenCalledWith('Cube state successfully imported!');
            });

            it('should handle cancelled import', async () => {
                // Arrange
                const uploadSpy = vi.spyOn(StatePersistence, 'uploadState');
                uploadSpy.mockResolvedValue(null);
                const controllerImportSpy = vi.spyOn((app as any).controller, 'importState');
                const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

                // Act
                await (app as any).importState();

                // Assert
                expect(uploadSpy).toHaveBeenCalled();
                // A cancelled picker is silent: no import, no error message.
                expect(controllerImportSpy).not.toHaveBeenCalled();
                expect(alertSpy).not.toHaveBeenCalled();
            });

            it('should alert when the uploaded file is invalid', async () => {
                // Arrange
                const uploadSpy = vi.spyOn(StatePersistence, 'uploadState');
                // Reject lazily: the rejection is created only when importState
                // awaits it, so it is never observed unhandled.
                uploadSpy.mockImplementation(() => {
                    throw new Error('Invalid state string format');
                });
                const controllerImportSpy = vi.spyOn((app as any).controller, 'importState');
                const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

                // Act
                await (app as any).importState();

                // Assert
                expect(controllerImportSpy).not.toHaveBeenCalled();
                expect(alertSpy).toHaveBeenCalledWith(
                    'Failed to import cube state. Please ensure the file is valid.'
                );
            });

            it('should handle import error', async () => {
                // Arrange
                const uploadSpy = vi.spyOn(StatePersistence, 'uploadState');
                const controllerImportSpy = vi.spyOn((app as any).controller, 'importState');
                const stateManager = new StateManager(3);
                const moveHistory = new MoveHistory([]);
                const mockResult = { state: stateManager.getCurrentState(), moveHistory };
                uploadSpy.mockResolvedValue(mockResult);
                controllerImportSpy.mockImplementation(() => {
                    throw new Error('Invalid state');
                });
                const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

                // Act
                await (app as any).importState();

                // Assert
                expect(alertSpy).toHaveBeenCalledWith(
                    'Failed to import cube state. Please ensure the file is valid.'
                );
            });
        });
    });

    describe('restoreSavedState', () => {
        let app: Application;

        beforeEach(() => {
            // Clear all mocks
            vi.clearAllMocks();

            // Set up basic DOM
            document.body.innerHTML = `
            <div id="app">
                <div id="visualizations"></div>
            </div>
        `;
            app = new Application();
        });

        it('should do nothing when no saved state exists', () => {
            // Arrange
            (StatePersistence.loadState as any).mockReturnValue(null);

            // Act
            app.initialize();

            // Assert
            expect(StatePersistence.loadState).toHaveBeenCalled();
            expect(StatePersistence.stringToState).not.toHaveBeenCalled();
        });

        it('should successfully restore saved state when valid state exists', () => {
            // Arrange
            const mockStateString = 'valid-state-string';
            const mockState = {
                /* mock state */
            };
            const mockMoveHistory = {
                /* mock move history */
            };

            (StatePersistence.loadState as any).mockReturnValue(mockStateString);
            (StatePersistence.stringToState as any).mockReturnValue({
                state: mockState,
                moveHistory: mockMoveHistory,
            });

            const controllerSpy = vi.spyOn((app as any).controller, 'importState');

            // Act
            app.initialize();

            // Assert
            expect(StatePersistence.loadState).toHaveBeenCalled();
            expect(StatePersistence.stringToState).toHaveBeenCalledWith(mockStateString);
            expect(controllerSpy).toHaveBeenCalledWith(mockState, mockMoveHistory);
        });

        it('should handle invalid state string gracefully', () => {
            // Arrange
            const mockStateString = 'invalid-state-string';

            (StatePersistence.loadState as any).mockReturnValue(mockStateString);
            (StatePersistence.stringToState as any).mockReturnValue(null);

            // Act
            app.initialize();

            // Assert
            expect(StatePersistence.loadState).toHaveBeenCalled();
            expect(StatePersistence.stringToState).toHaveBeenCalledWith(mockStateString);
        });

        it('should handle exceptions during state restoration', () => {
            // Arrange
            const mockStateString = 'corrupted-state-string';
            const mockError = new Error('Parse error');

            (StatePersistence.loadState as any).mockReturnValue(mockStateString);
            (StatePersistence.stringToState as any).mockImplementation(() => {
                throw mockError;
            });

            // Act
            app.initialize();

            // Assert
            expect(StatePersistence.loadState).toHaveBeenCalled();
            expect(StatePersistence.stringToState).toHaveBeenCalledWith(mockStateString);
        });
    });

    describe('setupStatePersistence', () => {
        it('should save state on beforeunload', () => {
            // Arrange
            app.initialize();
            const saveStateSpy = vi.spyOn(StatePersistence, 'saveState');
            const controllerExportSpy = vi.spyOn((app as any).controller, 'exportState');
            const mockExported = { state: {} as any, moveHistory: undefined };
            controllerExportSpy.mockReturnValue(mockExported);

            // Act
            window.dispatchEvent(new Event('beforeunload'));

            // Assert
            expect(saveStateSpy).toHaveBeenCalledWith(mockExported.state, mockExported.moveHistory);
        });

        it('should save state periodically via setInterval', () => {
            // Arrange
            vi.useFakeTimers();
            app.initialize();
            const saveStateSpy = vi.spyOn(StatePersistence, 'saveState');
            const controllerExportSpy = vi.spyOn((app as any).controller, 'exportState');
            const mockExported = { state: {} as any, moveHistory: undefined };
            controllerExportSpy.mockReturnValue(mockExported);

            // Act
            vi.advanceTimersByTime(30000);

            // Assert
            expect(saveStateSpy).toHaveBeenCalled();
            vi.useRealTimers();
        });
    });

    describe('handleKeyDown / handleKeyUp preventDefault', () => {
        beforeEach(() => {
            app.initialize();
        });

        it('should call preventDefault when keyDown is handled by ViewManager', () => {
            // Arrange
            const viewManager = (app as any).viewManager;
            vi.spyOn(viewManager, 'handleKeyDown').mockReturnValue(true);
            const event = new KeyboardEvent('keydown', {
                key: 'r',
                bubbles: true,
                cancelable: true,
            });
            const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

            // Act
            document.dispatchEvent(event);

            // Assert
            expect(preventDefaultSpy).toHaveBeenCalled();
        });

        it('should not call preventDefault when keyDown is not handled', () => {
            // Arrange
            const viewManager = (app as any).viewManager;
            vi.spyOn(viewManager, 'handleKeyDown').mockReturnValue(false);
            const event = new KeyboardEvent('keydown', {
                key: 'r',
                bubbles: true,
                cancelable: true,
            });
            const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

            // Act — call the private method directly to avoid interference from stale document listeners
            (app as any).handleKeyDown(event);

            // Assert
            expect(preventDefaultSpy).not.toHaveBeenCalled();
        });

        it('should call preventDefault when keyUp is handled by ViewManager', () => {
            // Arrange
            const viewManager = (app as any).viewManager;
            vi.spyOn(viewManager, 'handleKeyUp').mockReturnValue(true);
            const event = new KeyboardEvent('keyup', { key: 'r', bubbles: true, cancelable: true });
            const preventDefaultSpy = vi.spyOn(event, 'preventDefault');

            // Act — call the private method directly to avoid interference from stale document listeners
            (app as any).handleKeyUp(event);

            // Assert
            expect(preventDefaultSpy).toHaveBeenCalled();
        });
    });

    describe('setupMenuToggle', () => {
        let app: Application;

        const mockMatchMedia = (isDesktop: boolean): void => {
            Object.defineProperty(window, 'matchMedia', {
                writable: true,
                configurable: true,
                value: vi.fn().mockImplementation(() => ({
                    matches: isDesktop,
                    media: '(min-width: 1025px)',
                    onchange: null,
                    addListener: vi.fn(),
                    removeListener: vi.fn(),
                    addEventListener: vi.fn(),
                    removeEventListener: vi.fn(),
                    dispatchEvent: vi.fn(),
                })),
            });
        };

        beforeEach(() => {
            mockMatchMedia(false);
            document.body.innerHTML = `
                <div id="visualizations"></div>
                <button class="menu-toggle" aria-expanded="false"></button>
                <button class="controls-close"></button>
                <div class="controls"></div>
                <div class="controls-overlay"></div>
            `;
            app = new Application();
            app.initialize();
        });

        it('should open the panel when toggle is clicked while closed', () => {
            // Arrange
            const controls = document.querySelector('.controls')!;
            const overlay = document.querySelector('.controls-overlay')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;

            // Act
            toggle.click();

            // Assert
            expect(controls.classList.contains('controls--open')).toBe(true);
            expect(overlay.classList.contains('controls-overlay--visible')).toBe(true);
            expect(toggle.getAttribute('aria-expanded')).toBe('true');
        });

        it('should close the panel when toggle is clicked while open', () => {
            // Arrange
            const controls = document.querySelector('.controls')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;
            controls.classList.add('controls--open');

            // Act
            toggle.click();

            // Assert
            expect(controls.classList.contains('controls--open')).toBe(false);
            expect(toggle.getAttribute('aria-expanded')).toBe('false');
        });

        it('should hide the closed panel from the tab order with inert', () => {
            // Arrange — the panel is hidden by CSS (off-screen on mobile), and
            // CSS positioning alone does not remove it from the tab order.
            const controls = document.querySelector<HTMLElement>('.controls')!;

            // Assert — closed on load, and therefore unreachable by Tab
            expect(controls.classList.contains('controls--open')).toBe(false);
            expect(controls.hasAttribute('inert')).toBe(true);
            expect(controls.getAttribute('aria-hidden')).toBe('true');
        });

        it('should make the panel reachable when opened and unreachable again when closed', () => {
            // Arrange
            const controls = document.querySelector<HTMLElement>('.controls')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;

            // Act — open
            toggle.click();

            // Assert — open panels must stay fully reachable
            expect(controls.hasAttribute('inert')).toBe(false);
            expect(controls.hasAttribute('aria-hidden')).toBe(false);

            // Act — close
            toggle.click();

            // Assert — hidden again
            expect(controls.hasAttribute('inert')).toBe(true);
            expect(controls.getAttribute('aria-hidden')).toBe('true');
        });

        it('should mark the desktop-collapsed panel inert and clear it when expanded', () => {
            // Arrange
            mockMatchMedia(true);
            document.body.innerHTML = `
                <div class="container">
                    <div id="visualizations"></div>
                    <button class="menu-toggle" aria-expanded="false"></button>
                    <button class="controls-close"></button>
                    <div class="controls"></div>
                    <div class="controls-overlay"></div>
                </div>
            `;
            const app2 = new Application();
            app2.initialize();
            const controls = document.querySelector<HTMLElement>('.controls')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;

            // Act — collapse
            toggle.click();

            // Assert — the collapsed sidebar is translated off-screen but still
            // occupies the DOM, so it must be declared unreachable explicitly
            expect(controls.hasAttribute('inert')).toBe(true);
            expect(controls.getAttribute('aria-hidden')).toBe('true');

            // Act — expand
            toggle.click();

            // Assert — reachable again
            expect(controls.hasAttribute('inert')).toBe(false);
            expect(controls.hasAttribute('aria-hidden')).toBe(false);
        });

        it('should move focus out of the panel when it is closed while focus is inside', () => {
            // Arrange — the panel contains focusable controls, so a keyboard user
            // can be inside it when it closes.
            document.body.innerHTML = `
                <div id="visualizations"></div>
                <button class="menu-toggle" aria-expanded="false"></button>
                <button class="controls-close"></button>
                <div class="controls">
                    <button class="option">Option</button>
                </div>
                <div class="controls-overlay"></div>
            `;
            const app2 = new Application();
            app2.initialize();

            const controls = document.querySelector<HTMLElement>('.controls')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;
            const closeBtn = document.querySelector<HTMLButtonElement>('.controls-close')!;
            const option = document.querySelector<HTMLButtonElement>('.option')!;

            toggle.click();
            option.focus();
            expect(document.activeElement).toBe(option);

            // Act — close the panel while focus sits inside it
            closeBtn.click();

            // Assert — focus must not stay inside a subtree that is now both
            // `inert` and `aria-hidden`; it moves to the toggle that owns the panel.
            expect(controls.hasAttribute('inert')).toBe(true);
            expect(document.activeElement).toBe(toggle);
        });

        it('should close the panel when overlay is clicked', () => {
            // Arrange
            const controls = document.querySelector('.controls')!;
            const overlay = document.querySelector<HTMLElement>('.controls-overlay')!;
            controls.classList.add('controls--open');
            overlay.classList.add('controls-overlay--visible');

            // Act
            overlay.click();

            // Assert
            expect(controls.classList.contains('controls--open')).toBe(false);
            expect(overlay.classList.contains('controls-overlay--visible')).toBe(false);
        });

        it('should close the panel on Escape keydown when open', () => {
            // Arrange
            const controls = document.querySelector('.controls')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;
            controls.classList.add('controls--open');

            // Act
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            // Assert
            expect(controls.classList.contains('controls--open')).toBe(false);
            // toggle should receive focus
            expect(document.activeElement).toBe(toggle);
        });

        it('should open the panel on Escape when closed', () => {
            // Arrange
            const controls = document.querySelector('.controls')!;
            const overlay = document.querySelector('.controls-overlay')!;
            // controls is already closed (no controls--open class)

            // Act
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            // Assert
            expect(controls.classList.contains('controls--open')).toBe(true);
            expect(overlay.classList.contains('controls-overlay--visible')).toBe(true);
        });

        it('should do nothing when required DOM elements are absent', () => {
            // Arrange
            document.body.innerHTML = '<div id="visualizations"></div>';
            const app2 = new Application();

            // Act & Assert — must not throw
            expect(() => app2.initialize()).not.toThrow();
        });

        it('should default to expanded controls in desktop mode', () => {
            // Arrange
            mockMatchMedia(true);
            document.body.innerHTML = `
                <div class="container">
                    <div id="visualizations"></div>
                    <button class="menu-toggle" aria-expanded="false"></button>
                    <button class="controls-close"></button>
                    <div class="controls"></div>
                    <div class="controls-overlay"></div>
                </div>
            `;
            const app2 = new Application();

            // Act
            app2.initialize();

            // Assert
            const controls = document.querySelector('.controls')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;
            expect(controls.classList.contains('controls--desktop-collapsed')).toBe(false);
            expect(toggle.getAttribute('aria-expanded')).toBe('true');
        });

        it('should toggle desktop collapsed state on Escape key', () => {
            // Arrange
            mockMatchMedia(true);
            document.body.innerHTML = `
                <div class="container">
                    <div id="visualizations"></div>
                    <button class="menu-toggle" aria-expanded="false"></button>
                    <button class="controls-close"></button>
                    <div class="controls"></div>
                    <div class="controls-overlay"></div>
                </div>
            `;
            const app2 = new Application();
            app2.initialize();

            const controls = document.querySelector('.controls')!;
            const container = document.querySelector('.container')!;

            // Act: collapse via Escape
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            // Assert: collapsed
            expect(controls.classList.contains('controls--desktop-collapsed')).toBe(true);
            expect(container.classList.contains('container--controls-collapsed')).toBe(true);

            // Act: expand via Escape
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

            // Assert: expanded
            expect(controls.classList.contains('controls--desktop-collapsed')).toBe(false);
            expect(container.classList.contains('container--controls-collapsed')).toBe(false);
        });

        it('should collapse and expand controls when clicking toggle in desktop mode', () => {
            // Arrange
            mockMatchMedia(true);
            document.body.innerHTML = `
                <div class="container">
                    <div id="visualizations"></div>
                    <button class="menu-toggle" aria-expanded="false"></button>
                    <button class="controls-close"></button>
                    <div class="controls"></div>
                    <div class="controls-overlay"></div>
                </div>
            `;
            const app2 = new Application();
            app2.initialize();

            const controls = document.querySelector('.controls')!;
            const container = document.querySelector('.container')!;
            const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle')!;

            // Act: collapse
            toggle.click();

            // Assert: collapsed
            expect(controls.classList.contains('controls--desktop-collapsed')).toBe(true);
            expect(container.classList.contains('container--controls-collapsed')).toBe(true);
            expect(toggle.getAttribute('aria-expanded')).toBe('false');

            // Act: expand
            toggle.click();

            // Assert: expanded
            expect(controls.classList.contains('controls--desktop-collapsed')).toBe(false);
            expect(container.classList.contains('container--controls-collapsed')).toBe(false);
            expect(toggle.getAttribute('aria-expanded')).toBe('true');
        });
    });

    describe('setupControlVisibilityPersistence', () => {
        it('should restore open=true from localStorage', () => {
            // Arrange
            document.body.innerHTML = `
                <div id="visualizations"></div>
                <div class="controls">
                    <details class="control-section" data-persist>
                        <summary><h2>MySection</h2></summary>
                    </details>
                </div>
            `;
            localStorage.setItem('controls.visibility.open:mysection', 'true');
            const app2 = new Application();

            // Act
            app2.initialize();

            // Assert
            const section = document.querySelector('.control-section') as HTMLDetailsElement;
            expect(section.open).toBe(true);
        });

        it('should persist open=false when toggle fires after closing', () => {
            // Arrange
            document.body.innerHTML = `
                <div id="visualizations"></div>
                <div class="controls">
                    <details class="control-section" data-persist open>
                        <summary><h2>MySection</h2></summary>
                    </details>
                </div>
            `;
            const app2 = new Application();
            app2.initialize();
            const section = document.querySelector('.control-section') as HTMLDetailsElement;

            // Act
            section.open = false;
            section.dispatchEvent(new Event('toggle'));

            // Assert
            expect(localStorage.getItem('controls.visibility.open:mysection')).toBe('false');
        });

        it('should fall back to "section" label when h2 is absent', () => {
            // Arrange
            document.body.innerHTML = `
                <div id="visualizations"></div>
                <div class="controls">
                    <details class="control-section" data-persist open>
                        <summary>No heading</summary>
                    </details>
                </div>
            `;
            const app2 = new Application();

            // Act & Assert — must not throw
            expect(() => app2.initialize()).not.toThrow();
        });
    });

    describe('size selector', () => {
        beforeEach(() => {
            vi.clearAllMocks();
            document.body.innerHTML = `
                <div id="app">
                    <div id="visualizations"></div>
                    <div class="size-options"></div>
                </div>
            `;
        });

        it('builds a radio option for every supported size and reflects the active size', () => {
            // Arrange
            const app = new Application();
            app.initialize();

            // Act
            const radios = Array.from(
                document.querySelectorAll<HTMLInputElement>('.size-options input[type="radio"]')
            );

            // Assert — 2–7 offered, default 3 checked.
            expect(radios.map(r => r.value)).toEqual(['2', '3', '4', '5', '6', '7']);
            expect(radios.find(r => r.value === '3')?.checked).toBe(true);
        });

        it('switches the cube to a solved cube of the new size and persists it', () => {
            // Arrange
            const app = new Application();
            app.initialize();
            const saveLastSizeSpy = vi.spyOn(StatePersistence, 'saveLastSize');
            // The switch aborts when the current state cannot be saved; make the
            // mock save succeed so the switch proceeds.
            (StatePersistence.saveState as any).mockReturnValue(true);

            // Act — select size 4 via the radio.
            const radio4 = document.querySelector<HTMLInputElement>(
                '.size-options input[value="4"]'
            )!;
            radio4.checked = true;
            radio4.dispatchEvent(new Event('change', { bubbles: true }));

            // Assert
            expect(app.getCurrentSize()).toBe(4);
            expect(saveLastSizeSpy).toHaveBeenCalledWith(4);
            expect((app as any).controller.getCubeSize()).toBe(4);
        });

        it('preserves the previous size state across switch and back (per-size slots)', () => {
            // Arrange — mock persistence round-trips the current size.
            const saveSpy = vi.spyOn(StatePersistence, 'saveState');
            (StatePersistence.saveState as any).mockReturnValue(true);
            const app = new Application();
            app.initialize();

            // Act — scramble 3x3, switch to 4x4, switch back.
            (app as any).controller.scramble(5);
            const exportSpy = vi.spyOn((app as any).controller, 'exportState');
            (app as any).switchSize(4);
            (app as any).switchSize(3);

            // Assert — the 3x3 state was saved on the way out (R4/R6 per-size).
            expect(saveSpy).toHaveBeenCalled();
            expect(exportSpy).toHaveBeenCalled();
            expect(app.getCurrentSize()).toBe(3);
        });

        it('aborts the switch and keeps the current cube when saving fails', () => {
            // Arrange
            (StatePersistence.saveState as any).mockReturnValue(false);
            const app = new Application();
            app.initialize();
            const controller = (app as any).controller;

            // Act — attempt to switch to size 4.
            (app as any).switchSize(4);

            // Assert — the switch did not happen and the original controller survives.
            expect(app.getCurrentSize()).toBe(3);
            expect((app as any).controller).toBe(controller);
        });

        it('first launch with no saved size defaults to 3x3', () => {
            // Arrange
            (StatePersistence.loadLastSize as any).mockReturnValue(null);
            const app = new Application();

            // Assert
            expect(app.getCurrentSize()).toBe(3);
        });

        it('restores a saved last size on launch', () => {
            // Arrange
            (StatePersistence.loadLastSize as any).mockReturnValue(6);
            const app = new Application();

            // Assert
            expect(app.getCurrentSize()).toBe(6);
        });

        it('falls back to 3x3 when the saved size is unsupported', () => {
            // Arrange
            (StatePersistence.loadLastSize as any).mockReturnValue(9);
            const app = new Application();

            // Assert
            expect(app.getCurrentSize()).toBe(3);
        });

        it('falls back to a solved cube when the restored state is corrupted', () => {
            // Arrange
            (StatePersistence.loadLastSize as any).mockReturnValue(4);
            (StatePersistence.loadState as any).mockReturnValue('corrupted-string');
            (StatePersistence.stringToState as any).mockReturnValue(null);
            const app = new Application();

            // Act — must not throw; controller is a solved 4x4.
            expect(() => app.initialize()).not.toThrow();
            expect(app.getCurrentSize()).toBe(4);
            expect((app as any).controller.isSolved()).toBe(true);
        });
    });
});
