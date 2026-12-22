// The pinned toolbars at the top of a tab (UI cleanup, 2026-12-21: these were copied into each tab).
import {getCurrentInstance, onBeforeUnmount, onMounted, ref} from '@vue/composition-api';

// How tall an element is for the one sticking under it: one pixel less, rounded down, so it overlaps the edge instead of leaving a gap
// that shows what is behind.
export const pinnedHeight = (element) => Math.max(0, Math.floor(element.getBoundingClientRect().height) - 1);

/**
 * The card folders pinned at the top of a tab (components/CardFolderBar.vue): bind folderToolbar as the ref of their row. The tab's
 * toolbar sticks under them (folderToolbarHeight); pinned (the tab scrolled), they get room above them (folderToolbarPinned), which
 * makes them taller.
 * @return {{folderToolbar: Object, folderToolbarHeight: Object, folderToolbarPinned: Object}} Refs.
 */
export function usePinnedFolders() {
  const folderToolbar = ref(null);
  const folderToolbarHeight = ref(0);
  const folderToolbarPinned = ref(false);
  let container = null;
  let observer = null;
  const update = () => {
    const element = folderToolbar.value;
    if (!element || !container) return;
    folderToolbarPinned.value = element.getBoundingClientRect().top <= container.getBoundingClientRect().top + 1;
    folderToolbarHeight.value = pinnedHeight(element);
  };
  onMounted(() => {
    const element = folderToolbar.value;
    if (!element) return;
    folderToolbarHeight.value = pinnedHeight(element);
    container = element.closest('.editor-container');
    if (container) {
      container.addEventListener('scroll', update);
      update();
    }
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        folderToolbarHeight.value = pinnedHeight(element);
      });
      observer.observe(element, {box: 'border-box'});
    }
  });
  onBeforeUnmount(() => {
    if (observer) observer.disconnect();
    if (container) container.removeEventListener('scroll', update);
  });
  return {folderToolbar, folderToolbarHeight, folderToolbarPinned};
}

/**
 * Whether the tab has scrolled (its toolbar then grows its padding and shows its bottom line).
 * @param {?string=} selector What scrolls in the component (.editor-container on most tabs); null: the component itself.
 * @return {Object} A ref, true while scrolled.
 */
export function useScrolledFlag(selector = '.editor-container') {
  const instance = getCurrentInstance();
  const scrolled = ref(false);
  let container = null;
  const handle = (event) => {
    scrolled.value = event.target.scrollTop > 0;
  };
  onMounted(() => {
    const root = instance.proxy.$el;
    container = selector ? root.querySelector(selector) : root;
    if (container) container.addEventListener('scroll', handle);
  });
  onBeforeUnmount(() => {
    if (container) container.removeEventListener('scroll', handle);
  });
  return scrolled;
}
