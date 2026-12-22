import {computed} from '@vue/composition-api';
import {useConfigurationStorage, useTransparencyCheckerStorage, useWorkspaceStorage} from './project';
import {color7800ToCss, shownScreenColor7800Of} from '../utils/sprite-7800';

// The checkerboard button of the graphics editors (one setting for every tab and both consoles, asked 2026-12-21), and the color the
// second console's see-through pixels show with it off (PixelEditor's offColor): the screen color of the background background() gives,
// else the project's. (A 2600 graphic with it off shows its background colors, as before.)
export const useTransparencyChecker = (background = () => null) => {
  const showChecker = useTransparencyCheckerStorage();
  const configurationStorage = useConfigurationStorage();
  const workspaceStorage = useWorkspaceStorage();
  // (screenColor: that color whether the checkerboard is on or off.)
  const screenColor = computed(() => color7800ToCss(shownScreenColor7800Of(configurationStorage.value || {}, background(), workspaceStorage.value)));
  const offColor = computed(() => (showChecker.value ? null : screenColor.value));
  return {showChecker, offColor, screenColor};
};

