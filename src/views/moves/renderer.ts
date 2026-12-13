import { MoveHistory } from '@/cube/core/move-history';
import { CubeSize } from '@/cube/types';
import { MOVE_ICONS, generateSvgForSymbol, isolateSvgIds, resolveMoveIcon } from '@/icons';
import buttonStyles from '@/styles/buttons.module.css';

import styles from './moves-view.module.css';

/**
 * Renderer for the Moves View - handles DOM creation and rendering logic.
 */
export class MovesViewRenderer {
    private moveListContainer?: HTMLElement;
    private showAsIcons: boolean = false;
    private lastRenderShowAsIcons: boolean = false;
    /** Index of the item that currently carries the `current` CSS class, or -1 if unknown. */
    private lastCurrentIndex: number = -1;
    /** Active cube size, used to resolve size-specific fallback icons (U4). */
    private cubeSize: CubeSize = 3;
    /** Cube size used for the last render, so a size change forces a re-render. */
    private lastRenderCubeSize: CubeSize = 3;

    constructor(
        private container: HTMLElement,
        private moveHistory: MoveHistory,
        private viewStyles: typeof styles,
        private btnStyles: typeof buttonStyles,
        private moveIcons: typeof MOVE_ICONS
    ) {}

    /**
     * Initialize the DOM structure for the moves view.
     */
    initializeDOM(): void {
        // Create main container.
        const mainContainer = document.createElement('div');
        mainContainer.className = this.viewStyles.mainContainer;

        // Create padded wrapper for the list.
        const listWrapper = document.createElement('div');
        listWrapper.className = this.viewStyles.listWrapper;

        // Create scrollable move list container.
        this.moveListContainer = document.createElement('div');
        this.moveListContainer.className = this.viewStyles.moveList;

        listWrapper.appendChild(this.moveListContainer);
        mainContainer.appendChild(listWrapper);

        this.container.appendChild(mainContainer);
    }

    /**
     * Update the display mode for showing moves as icons or text.
     */
    setShowAsIcons(showAsIcons: boolean): void {
        this.showAsIcons = showAsIcons;
    }

    /** Update the active cube size (used to resolve fallback icons). */
    setCubeSize(cubeSize: CubeSize): void {
        this.cubeSize = cubeSize;
    }

    /** Update the move history reference (used after state import). */
    setMoveHistory(moveHistory: MoveHistory): void {
        this.moveHistory = moveHistory;
    }

    /**
     * Full render - re-renders the entire move history.
     */
    render(): void {
        if (!this.moveListContainer || !this.moveHistory) return;

        const history = this.moveHistory.getHistory();
        const currentIndex = this.moveHistory.getCurrentIndex();

        if (history.length === 0) {
            this.moveListContainer.innerHTML = '';
            this.lastCurrentIndex = -1;
            this.renderEmptyState();
            this.lastRenderShowAsIcons = this.showAsIcons;
            this.lastRenderCubeSize = this.cubeSize;
            return;
        }

        // Get current DOM children (excluding empty state).
        const children = Array.from(this.moveListContainer.children) as HTMLElement[];

        // Remove empty state if present.
        if (children.length === 1 && children[0].classList.contains(this.viewStyles.emptyState)) {
            this.moveListContainer.innerHTML = '';
            this.lastCurrentIndex = -1;
            children.length = 0;
        }

        // Force full re-render if display mode or cube size changed (cube size
        // determines which icons fallback moves resolve to).
        if (
            this.showAsIcons !== this.lastRenderShowAsIcons ||
            this.cubeSize !== this.lastRenderCubeSize
        ) {
            this.moveListContainer.innerHTML = '';
            this.lastCurrentIndex = -1;
            children.length = 0;
            this.lastRenderShowAsIcons = this.showAsIcons;
            this.lastRenderCubeSize = this.cubeSize;
        }

        // Adjust DOM to match history length.
        if (children.length > history.length) {
            // History diverged (new move after undo) - remove excess items.
            for (let i = children.length - 1; i >= history.length; i--) {
                children[i].remove();
            }
        } else if (children.length < history.length) {
            // New moves added - append new items.
            for (let i = children.length; i < history.length; i++) {
                const moveItem = this.createMoveItem(history[i], i);
                this.moveListContainer.appendChild(moveItem);
            }
        }

        // Update any surviving items whose move changed (e.g. truncation after undo
        // followed by a new move replaces entries at the same index positions).
        const survivingCount = Math.min(history.length, this.moveListContainer.children.length);
        for (let i = 0; i < survivingCount; i++) {
            const item = this.moveListContainer.children[i] as HTMLElement;
            if (item.dataset.move !== history[i]) {
                const updated = this.createMoveItem(history[i], i);
                this.moveListContainer.replaceChild(updated, item);
            }
        }

        // O(1) current-marker update: only touch the two elements whose class changes.
        // This avoids iterating the entire list on every move, which on long histories
        // blocked the main thread long enough to drop animation frames.
        const allItems = this.moveListContainer.children;
        if (this.lastCurrentIndex !== currentIndex) {
            if (this.lastCurrentIndex >= 0 && this.lastCurrentIndex < allItems.length) {
                (allItems[this.lastCurrentIndex] as HTMLElement).classList.remove(
                    this.viewStyles.current
                );
            }
            if (currentIndex >= 0 && currentIndex < allItems.length) {
                (allItems[currentIndex] as HTMLElement).classList.add(this.viewStyles.current);
            }
            this.lastCurrentIndex = currentIndex;

            // Auto-scroll only when the current position actually changes so that
            // a user who has manually scrolled away is not forcibly snapped back
            // on unrelated re-renders.
            this.scrollToCurrentPosition();
        }

        // Track display mode for next render.
        this.lastRenderShowAsIcons = this.showAsIcons;
    }

    /**
     * Create a DOM element for a single move item.
     */
    private createMoveItem(move: string, index: number): HTMLElement {
        const moveItem = document.createElement('div');
        moveItem.className = this.viewStyles.moveItem;
        moveItem.dataset.move = move;

        // Create move number.
        const moveNumber = document.createElement('span');
        moveNumber.className = this.viewStyles.moveNumber;
        moveNumber.textContent = `${index + 1}.`;

        // Create move display (icon or notation).
        const moveDisplay = document.createElement('span');

        if (this.showAsIcons) {
            // Exact preset icon first (unchanged from today); otherwise resolve a
            // family-base glyph fallback for size-specific moves (U5/R3/R4).
            const iconMeta = this.moveIcons[move];
            const resolution =
                iconMeta === undefined ? resolveMoveIcon(move, this.cubeSize) : undefined;

            if (iconMeta || resolution) {
                moveDisplay.className = `${this.viewStyles.moveIcon} ${this.btnStyles['btn']} ${this.btnStyles['btn-primary']} ${this.btnStyles['btn-icon']} ${this.btnStyles['btn-has-svg']}`;

                // Fallback labels keep original case and fit the tile (R5b). A
                // resolution can only be a family fallback (exact presets are
                // served by `iconMeta`), so its presence marks a fallback label.
                if (resolution) {
                    moveDisplay.innerHTML = isolateSvgIds(
                        generateSvgForSymbol(resolution.symbolId)
                    );
                    this.appendIconLabel(moveDisplay, move, resolution.labelPosition, true);
                } else if (iconMeta) {
                    moveDisplay.innerHTML = isolateSvgIds(iconMeta.svg);
                    this.appendIconLabel(moveDisplay, move, iconMeta.labelPosition, false);
                }
            } else {
                // Fallback to text notation (malformed/unresolvable, R7).
                moveDisplay.className = this.viewStyles.moveIcon;
                moveDisplay.textContent = move;
            }
        } else {
            moveDisplay.className = this.viewStyles.moveNotation;
            moveDisplay.textContent = move;
        }

        moveItem.appendChild(moveNumber);
        moveItem.appendChild(moveDisplay);

        return moveItem;
    }

    /**
     * Append the notation label overlay to an icon tile.
     * @param labelPosition Position variant from metadata/resolution ('none' skips it).
     * @param isFallbackLabel When true, the label is a fallback notation ("3Rw2")
     * that keeps its original case and fits the tile (R5b); exact-icon labels
     * render as today.
     */
    private appendIconLabel(
        moveDisplay: HTMLElement,
        move: string,
        labelPosition: string | undefined,
        isFallbackLabel: boolean
    ): void {
        const position = labelPosition || 'bottom-right';
        if (position === 'none') return;

        const labelSpan = document.createElement('span');
        labelSpan.className = isFallbackLabel
            ? `${this.btnStyles['btn-icon-label']} ${this.viewStyles.fallbackLabel} ${this.btnStyles[`btn-icon-label-${position}`]}`
            : `${this.btnStyles['btn-icon-label']} ${this.btnStyles[`btn-icon-label-${position}`]}`;
        labelSpan.textContent = move;
        moveDisplay.appendChild(labelSpan);
    }

    /**
     * Render the empty state when there are no moves.
     */
    private renderEmptyState(): void {
        if (!this.moveListContainer) return;

        const emptyState = document.createElement('div');
        emptyState.className = this.viewStyles.emptyState;
        emptyState.textContent = 'No moves yet. Start solving!';

        this.moveListContainer.appendChild(emptyState);
    }

    /**
     * Scroll to the current position in the move list.
     * Deferred to the next animation frame so it doesn't issue a forced synchronous
     * layout during the same JS task that starts a cube animation — which would cause
     * dropped frames when the move history is long.
     */
    private scrollToCurrentPosition(): void {
        if (!this.moveListContainer) return;

        const container = this.moveListContainer;
        const currentClass = this.viewStyles.current;

        requestAnimationFrame(() => {
            const currentItem = container.querySelector(`.${currentClass}`);
            if (currentItem) {
                currentItem.scrollIntoView({ behavior: 'auto', block: 'nearest' });
            }
        });
    }
}
