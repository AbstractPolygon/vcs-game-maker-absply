<template>
  <v-app id="inspire" :class="{'hide-description-text': hideDescriptionText, 'hide-toolbar-labels': hideToolbarLabels, 'desaturate-app-colors': desaturateAppColors, 'dark-mode': darkMode, 'colorblind-mode': colorblindMode, 'no-top-toolbar': hideTopToolbar}">
    <div v-if="!hideTopToolbar" class="app-logo">
      <img src="./assets/logo.svg" alt="VCS Game Maker" class="app-logo-img" />
      <div class="app-logo-version">{{ version }}</div>
    </div>

    <v-app-bar
      v-if="!hideTopToolbar"
      app
      clipped-right
      flat
      height="72"
      color="white"
      class="navigation-list top-toolbar"
    >
        <v-btn to="/" link text class="actions-item" title="Actions" elevation="0">
          <v-icon>mdi-chart-scatter-plot</v-icon>
          <span class="top-toolbar-label">Actions</span>
        </v-btn>

        <v-btn to="/titlescreen" link text class="titlescreen-item" title="Title β" elevation="0">
          <v-icon>mdi-image-frame</v-icon>
          <span class="top-toolbar-label">Title β</span>
        </v-btn>

        <!-- The pictures shown during the game, second console only (asked 2026-12-20: before the Sprite tab, in this toolbar and the side one). -->
        <v-btn v-if="console7800" to="/pictures" link text class="pictures-item" title="Pictures" elevation="0">
          <v-icon>mdi-image-area</v-icon>
          <span class="top-toolbar-label">Pictures</span>
        </v-btn>

        <v-btn to="/player" link text class="player-item" title="Sprite" elevation="0">
          <v-icon>mdi-human-handsup</v-icon>
          <span class="top-toolbar-label">Sprite</span>
        </v-btn>

        <v-btn to="/background" link text class="background-item" title="Playfield" elevation="0">
          <v-icon>mdi-map</v-icon>
          <span class="top-toolbar-label">Playfield</span>
        </v-btn>

        <v-btn to="/scene" link text class="scene-item" title="Scene α" elevation="0">
          <v-icon>mdi-image-filter-center-focus-strong</v-icon>
          <span class="top-toolbar-label">Scene α</span>
        </v-btn>

        <v-btn to="/soundfx" link text class="sound-item" title="Sound" elevation="0">
          <v-icon>mdi-waveform</v-icon>
          <span class="top-toolbar-label">Sound</span>
        </v-btn>

        <v-btn to="/music" link text class="music-item" title="Music β" elevation="0">
          <v-icon>mdi-music-note</v-icon>
          <span class="top-toolbar-label">Music β</span>
        </v-btn>

        <v-btn v-if="configurationStorage && configurationStorage.enableAtariVox && !configurationStorage.pxe" to="/vox" link text class="voice-item" title="Vox α" elevation="0">
          <v-icon>mdi-chat-processing-outline</v-icon>
          <span class="top-toolbar-label">Vox α</span>
        </v-btn>

        <v-btn to="/text" link text class="text-tab-item" title="Text" elevation="0">
          <v-icon>mdi-card-text-outline</v-icon>
          <span class="top-toolbar-label">Text</span>
        </v-btn>

        <v-btn to="/data" link text class="data-item" title="Data" elevation="0">
          <v-icon>mdi-table</v-icon>
          <span class="top-toolbar-label">Data</span>
        </v-btn>

        <v-btn to="/scorefont" link text class="scorefont-item" title="Score" elevation="0">
          <v-icon>mdi-numeric</v-icon>
          <span class="top-toolbar-label">Score</span>
        </v-btn>

        <v-btn to="/generated" link text class="generated-item" title="Generated" elevation="0">
          <v-icon>mdi-card-text</v-icon>
          <span class="top-toolbar-label">Generated</span>
        </v-btn>

        <v-btn to="/configuration" link text class="configuration-item" title="Options" elevation="0">
          <v-icon>mdi-cog</v-icon>
          <span class="top-toolbar-label">Options</span>
        </v-btn>

        <v-btn to="/project" link text class="project-item" title="Project" elevation="0">
          <v-icon>mdi-pencil-ruler</v-icon>
          <span class="top-toolbar-label">Project</span>
        </v-btn>

        <v-btn to="/about" link text class="about-item" title="About" elevation="0">
          <v-icon>mdi-information-outline</v-icon>
          <span class="top-toolbar-label">About</span>
        </v-btn>
    </v-app-bar>

    <v-navigation-drawer
      v-if="!hideSidebar"
      v-model="drawer"
      app
      clipped
      :width="effectiveSidebarWidth"
      :mobile-breakpoint="0"
      class="nav-drawer"
      :class="{'sidebar-stacked': sidebarStacked}"
    >
      <div class="nav-drawer-inner" :style="{paddingBottom: errorHeight + 'px'}">
      <div v-if="hideTopToolbar && (hideToolbarLabels || sidebarStacked)" class="sidebar-logo">
        <img src="./assets/logo-circle.svg" alt="VCS Game Maker" class="sidebar-logo-img" />
        <div class="sidebar-logo-version">{{ version }}</div>
      </div>
      <div v-else-if="hideTopToolbar" class="sidebar-logo sidebar-logo-wide">
        <img src="./assets/logo.svg" alt="VCS Game Maker" class="sidebar-logo-wide-img" />
        <div class="app-logo-version">{{ version }}</div>
      </div>
      <v-list
        class="navigation-list"
      >
        <v-list-item
          to="/"
          link
          class="actions-item"
          :title="hideToolbarLabels ? 'Actions' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-chart-scatter-plot</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Actions</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/titlescreen"
          link
          class="titlescreen-item"
          :title="hideToolbarLabels ? 'Title β' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-image-frame</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Title β</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          v-if="console7800"
          to="/pictures"
          link
          class="pictures-item"
          :title="hideToolbarLabels ? 'Pictures' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-image-area</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Pictures</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/player"
          link
          class="player-item"
          :title="hideToolbarLabels ? 'Sprite' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-human-handsup</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Sprite</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/background"
          link
          class="background-item"
          :title="hideToolbarLabels ? 'Playfield' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-map</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Playfield</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/scene"
          link
          class="scene-item"
          :title="hideToolbarLabels ? 'Scene α' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-image-filter-center-focus-strong</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Scene α</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/soundfx"
          link
          class="sound-item"
          :title="hideToolbarLabels ? 'Sound' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-waveform</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Sound</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/music"
          link
          class="music-item"
          :title="hideToolbarLabels ? 'Music β' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-music-note</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Music β</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          v-if="configurationStorage && configurationStorage.enableAtariVox && !configurationStorage.pxe"
          to="/vox"
          link
          class="voice-item"
          :title="hideToolbarLabels ? 'Vox α' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-chat-processing-outline</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Vox α</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/text"
          link
          class="text-tab-item"
          :title="hideToolbarLabels ? 'Text' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-card-text-outline</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Text</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/data"
          link
          class="data-item"
          :title="hideToolbarLabels ? 'Data' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-table</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Data</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/scorefont"
          link
          class="scorefont-item"
          :title="hideToolbarLabels ? 'Score' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-numeric</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Score</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/generated"
          link
          class="generated-item"
          :title="hideToolbarLabels ? 'Generated' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-card-text</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Generated</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/configuration"
          link
          class="configuration-item"
          :title="hideToolbarLabels ? 'Options' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-cog</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Options</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/project"
          link
          class="project-item"
          :title="hideToolbarLabels ? 'Project' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-pencil-ruler</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>Project</v-list-item-title>
          </v-list-item-content>
        </v-list-item>

        <v-list-item
          to="/about"
          link
          class="about-item"
          :title="hideToolbarLabels ? 'About' : null"
        >
          <v-list-item-icon>
            <v-icon>mdi-information-outline</v-icon>
          </v-list-item-icon>
          <v-list-item-content>
            <v-list-item-title>About</v-list-item-title>
          </v-list-item-content>
        </v-list-item>
      </v-list>
      </div>
    </v-navigation-drawer>

    <div
      v-if="!hideSidebar && !hideToolbarLabels"
      class="sidebar-resize-handle"
      title="Drag to resize the sidebar"
      :style="{left: (effectiveSidebarWidth - 5) + 'px', bottom: errorHeight + 'px'}"
      @mousedown.prevent="startResizeSidebar"
    ></div>

    <v-navigation-drawer
      v-model="emulatorVisible"
      app
      clipped
      right
      class="emulator-drawer"
      :width="emulatorWidth"
      :mobile-breakpoint="0"
    >
      <div class="emulator-drawer-inner" :style="{paddingBottom: errorHeight + 'px'}">
        <div class="emulator-toolbar-row" :class="{'emulator-toolbar-wrapped': emulatorToolbarWrapped}">
          <v-btn
            small
            class="emulator-refresh-button"
            title="Reload the emulator if it has disappeared"
            @click="handleRefreshEmulator"
          >
            <v-icon left small>mdi-refresh</v-icon>
            Refresh
          </v-btn>
          <div class="emulator-toolbar-icons">
            <v-btn
              icon
              small
              class="flat-icon-btn emulator-fullscreen-btn"
              title="Show the emulator full screen (Esc to leave)"
              @click="handleFullscreen"
            >
              <v-icon>mdi-fullscreen</v-icon>
            </v-btn>
            <v-btn
              icon
              small
              class="flat-icon-btn emulator-screenshot-btn"
              title="Save a screenshot of the emulator screen as a PNG"
              @click="handleScreenshot"
            >
              <v-icon>mdi-camera-outline</v-icon>
            </v-btn>
            <v-divider class="emulator-toolbar-divider" vertical />
            <v-btn
              v-if="debugAvailable"
              icon
              small
              class="flat-icon-btn emulator-debug-btn"
              :class="{'emulator-debug-btn-on': emulatorSettings.debugOverlay}"
              :title="emulatorSettings.debugOverlay ? 'Hide the debug info over the emulator screen' : 'Show debug info over the emulator screen'"
              @click="handleToggleDebugOverlay"
            >
              <v-icon>mdi-bug-outline</v-icon>
            </v-btn>
            <debug-settings-dialog v-if="debugAvailable"></debug-settings-dialog>
            <!-- The Harmony Cart popup (its icon here): connect the cart, the bankswitch files, the settings, saving for its SD card. For an
                 Atari 7800 project it is the Concerto's, saving for its SD card only. -->
            <harmony-cart-dialog
              ref="harmonyCartDialog"
              :rom="compiledRomBytes ? compiledRomBytes.output : null"
              :configuration="configurationStorage || {}"
              :disabled-reason="harmonyDisabledReason"
              :rom-name="romBaseName()"
              :concerto="console7800"
            />
            <key-mapping-dialog></key-mapping-dialog>
            <emulator-settings-dialog></emulator-settings-dialog>
          </div>
        </div>
        <div id="gopher2600-target-container" :style="emulatorScaleStyle">
          <div
            v-if="debugAvailable && emulatorSettings.debugOverlay && debugInfo"
            class="emulator-debug-overlay"
          >
            <pre>{{ debugText }}</pre>
            <table v-if="debugVariableRows.length" class="emulator-debug-table">
              <tr v-for="(row, rowIndex) in debugVariableRows" :key="rowIndex">
                <template v-for="(cell, cellIndex) in row">
                  <td :key="`n${cellIndex}`" class="emulator-debug-name">{{ cell.name }}</td>
                  <td :key="`v${cellIndex}`" class="emulator-debug-value">{{ cell.text }}</td>
                </template>
              </tr>
            </table>
          </div>
        </div>
        <div class="panel-switches-row mt-2">
          <v-btn
            small
            :color="emulatorPoweredOn ? 'green' : undefined"
            class="emulator-power-button"
            :class="{'emulator-power-button-on': emulatorPoweredOn}"
            title="Power the emulated console on or off"
            @click="handleTogglePower(!emulatorPoweredOn)"
          >
            <v-icon small>mdi-power</v-icon>
          </v-btn>
          <v-btn
            small
            :disabled="!lastLoadedRomBytes"
            title="Restart the ROM from the beginning, without building it"
            @click="handleRestartRom"
          >
            <v-icon small>mdi-restore</v-icon>
          </v-btn>
          <!-- The Atari 7800 has a Pause button where the 2600 has its Color/B&W switch: held down while the mouse is, as Select is. -->
          <v-btn
            v-if="console7800"
            small
            title="Pause button - press to pause the game (and again to go on), if the game reads it"
            @mousedown="handlePressPause"
            @mouseup="handleReleasePause"
            @mouseleave="handleReleasePause"
          >
            Pause
          </v-btn>
          <v-btn
            v-else
            small
            :color="emulatorColorMode ? 'primary' : undefined"
            title="Color/B&W switch"
            @click="handleToggleColorMode(!emulatorColorMode)"
          >
            {{ emulatorColorMode ? 'Color' : 'B&W' }}
          </v-btn>
          <v-btn
            small
            :color="emulatorLeftDifficultyPro ? 'primary' : undefined"
            title="Left (Player 1) difficulty switch"
            @click="handleToggleDifficulty('left', !emulatorLeftDifficultyPro)"
          >
            P1: {{ emulatorLeftDifficultyPro ? 'A' : 'B' }}
          </v-btn>
          <v-btn
            small
            :color="emulatorRightDifficultyPro ? 'primary' : undefined"
            title="Right (Player 2) difficulty switch"
            @click="handleToggleDifficulty('right', !emulatorRightDifficultyPro)"
          >
            P2: {{ emulatorRightDifficultyPro ? 'A' : 'B' }}
          </v-btn>
          <div class="emulator-select-reset-group">
            <v-btn
              small
              class="emulator-select-button"
              title="Select switch - hold to select (e.g. cycle game variation)"
              @mousedown="handlePressSelect"
              @mouseup="handleReleaseSelect"
              @mouseleave="handleReleaseSelect"
            >
              Select
            </v-btn>
            <v-btn
              small
              class="emulator-reset-button"
              title="Reset switch - hold to reset the running game"
              @mousedown="handlePressReset"
              @mouseup="handleReleaseReset"
              @mouseleave="handleReleaseReset"
            >
              Reset
            </v-btn>
          </div>
        </div>
        <div class="rom-buttons-row mt-2">
          <v-btn
            :color="romOutdated ? 'warning' : 'primary'"
            small
            :loading="building"
            :disabled="buildInProgress && !building"
            :title="buildInProgress && !building ?
              'A title screen preview is currently building - try again once it finishes' : undefined"
            @click="handleRomUpdate"
          >
            {{ romOutdated ? 'Update ROM' : 'ROM up to date' }}
          </v-btn>
          <v-btn
            v-if="building"
            color="error"
            small
            title="Stop the build"
            @click="handleRomCancel"
          >
            Cancel
          </v-btn>
          <v-menu v-model="romSaveMenuOpen" top offset-y>
            <template v-slot:activator="{ attrs }">
              <!-- The button opens this small menu to pick .bin or .a26 (.a78 for an Atari 7800 project). -->
              <v-btn
                color="primary"
                small
                :disabled="!hasCompiledRom"
                v-bind="attrs"
                @click="handleSaveRomClick"
              >
                Save ROM
              </v-btn>
            </template>
            <v-list v-if="console7800" dense>
              <v-list-item @click="handleRomDownload('a78')">
                <v-list-item-title>Save as .a78</v-list-item-title>
              </v-list-item>
            </v-list>
            <v-list v-else dense>
              <v-list-item @click="handleRomDownload('bin')">
                <v-list-item-title>Save as .bin</v-list-item-title>
              </v-list-item>
              <v-list-item @click="handleRomDownload('a26')">
                <v-list-item-title>Save as .a26</v-list-item-title>
              </v-list-item>
            </v-list>
          </v-menu>
          <!-- Writes the ROM into the Harmony Cart (developer mode). Shows only while a cart is connected and the ROM's bankswitch
               file, if it needs one, was added (the Harmony popup, its icon by the emulator settings). -->
          <v-btn
            v-if="harmonyReady"
            color="primary"
            small
            title="Write the ROM into the Harmony Cart over USB (developer mode)"
            @click="$refs.harmonyCartDialog.writeNow()"
          >
            Write ROM
          </v-btn>
        </div>
        <!-- The desktop app can also open the ROM in Stella: its button is on a row under the ROM buttons. -->
        <div v-if="isElectron && !console7800" class="rom-buttons-row mt-2">
          <v-btn
            color="primary"
            small
            :loading="launchingStella"
            :disabled="!hasCompiledRom"
            @click="handleTestInStella"
          >
            Test in Stella
          </v-btn>
        </div>
        <div
          v-if="romCapacityText"
          class="rom-capacity"
          :class="romCapacityLow ? 'rom-capacity-low' : ''"
        >
          {{ romCapacityText }}
        </div>
        <v-progress-linear
          v-if="romCapacityText && romCapacity.total.usableBytes"
          :value="romCapacityPercentFilled"
          :color="romCapacityBarColor"
          height="6"
          rounded
          class="rom-capacity-bar"
        />
        <div class="rom-capacity-log">
          <div v-if="romCapacitySummary" class="rom-capacity-summary">{{ romCapacitySummary }}</div>
          <!-- A 7800 build: the room 7800basic reports left (see romSpaceOf7800 in hooks/rom-7800.js). -->
          <div v-if="romSpaceLines7800.length" class="rom-capacity-variables">
            <div v-for="line in romSpaceLines7800" :key="line">{{ line }}</div>
          </div>
          <div v-if="romVariablesSummary" class="rom-capacity-summary"><strong>Total Variables:</strong> {{ romVariablesSummary }}</div>
          <div v-if="romDpcPlusRamText" class="rom-capacity-summary"><strong>DPC+ RAM:</strong> {{ romDpcPlusRamText }}</div>
          <div v-if="romDpcPlusRamItems.length" class="rom-capacity-variables">
            <div v-for="item in romDpcPlusRamItems" :key="item.name">{{ item.name }}: {{ item.bytes.toLocaleString() }} bytes</div>
          </div>
          <div v-if="romSystemVariableAssignments.length" class="rom-capacity-summary"><strong>System reserved:</strong></div>
          <div v-if="romSystemVariableAssignments.length" class="rom-capacity-variables">
            <div v-for="assignment in romSystemVariableAssignments" :key="assignment.slot">
              <strong>{{ assignment.slot }}:</strong> {{ assignment.name }}
            </div>
          </div>
          <div v-if="romBlockVariableAssignments.length" class="rom-capacity-summary"><strong>Required by blocks:</strong></div>
          <div v-if="romBlockVariableAssignments.length" class="rom-capacity-variables">
            <div v-for="assignment in romBlockVariableAssignments" :key="assignment.slot">
              <strong>{{ assignment.slot }}:</strong> {{ assignment.name }}<span
                v-if="assignment.sharedWith && assignment.sharedWith.length"
              >{{ ' / ' + assignment.sharedWith.join(' / ') }}</span>
            </div>
          </div>
          <div v-if="romUserVariableAssignments.length" class="rom-capacity-summary"><strong>User defined:</strong></div>
          <div v-if="romUserVariableAssignments.length" class="rom-capacity-variables">
            <div v-for="assignment in romUserVariableAssignments" :key="assignment.slot">
              <strong>{{ assignment.slot }}:</strong> {{ assignment.name }}<span
                v-if="assignment.sharedWith && assignment.sharedWith.length"
              >{{ ' / ' + assignment.sharedWith.join(' / ') }}</span>
            </div>
          </div>
          <div v-if="romCapacityBanks.length" class="rom-capacity-detail">
            <div v-for="bank in romCapacityBanks" :key="bank.number" class="rom-capacity-bank">
              <div class="rom-capacity-bank-header">
                <strong>Bank {{ bank.number }}:</strong> {{ bank.freeText }}
              </div>
              <div v-if="bank.contents.length" class="rom-capacity-bank-contents">
                <div v-for="part in bank.contents" :key="part.label">
                  <strong>{{ part.label }}{{ part.names ? ':' : '' }}</strong> {{ part.names }}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </v-navigation-drawer>

    <div
      v-if="emulatorVisible"
      class="emulator-resize-handle"
      title="Drag to resize the emulator"
      :style="{right: (emulatorWidth - 5) + 'px', bottom: errorHeight + 'px'}"
      @mousedown.prevent="startResize"
    ></div>

    <v-btn
      v-if="emulatorVisible"
      fab
      x-small
      dark
      color="grey"
      title="Hide the emulator preview to free up more space for the block editor"
      class="emulator-hide-button emulator-toggle-button"
      :style="{right: emulatorWidth + 'px'}"
      @click="emulatorVisible = false"
    >
      <v-icon small>mdi-chevron-right</v-icon>
    </v-btn>

    <v-btn
      v-if="!emulatorVisible"
      fab
      x-small
      dark
      color="grey"
      title="Show the emulator preview"
      class="emulator-show-button emulator-toggle-button"
      @click="emulatorVisible = true"
    >
      <v-icon small>mdi-chevron-left</v-icon>
    </v-btn>

    <v-main class="app-main">
      <div class="app-main-inner" :style="{height: `calc(100% - ${errorHeight}px)`}">
        <router-view :key="viewRemountKey"/>
      </div>
    </v-main>

    <palette-import-dialog-7800></palette-import-dialog-7800>

    <v-dialog v-model="soundKernelNotice.open" max-width="520">
      <v-card class="sound-kernel-notice">
        <v-card-title>{{ soundKernelNotice.title }}</v-card-title>
        <v-card-text>
          <p v-for="line in soundKernelNotice.lines" :key="line">{{ line }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text @click="soundKernelNotice.open = false">OK</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="tipOpen" max-width="520">
      <v-card v-if="tip">
        <v-card-title><v-icon :class="['tip-title-icon', 'mr-2', tip.tab.className]" :style="{top: tip.tab.offset + 'px'}">{{ tip.tab.icon }}</v-icon>Tip</v-card-title>
        <v-card-text>
          <p class="tip-message tip-text"><template v-for="(part, i) in tip.segments"><strong v-if="part.bold" :key="i">{{ part.text }}</strong><span v-else :key="i">{{ part.text }}</span></template></p>
          <p class="tip-message">
            Learn more:
            <template v-for="link in tip.links">
              <br :key="link.url + 'br'" />
              <a :key="link.url" :href="link.url" target="_blank" rel="noopener">{{ link.label }}</a>
            </template>
          </p>
        </v-card-text>
        <div class="tip-message tip-footnote">
          <a :href="tip.wikiUrl" target="_blank" rel="noopener">Full documentation</a>
        </div>
        <v-card-actions>
          <v-checkbox
            v-model="tipDontShowAgain"
            label="Don't show again"
            dense
            hide-details
            class="tip-dont-show mt-0 pt-0"
          ></v-checkbox>
          <v-spacer></v-spacer>
          <div class="tip-arrows">
            <span class="tip-counter">Tip {{ tip.index + 1 }} / {{ tip.count }}</span>
            <v-btn icon small class="flat-icon-btn" title="Previous tip" @click="tip = tipNear(tip, -1)">
              <v-icon>mdi-chevron-left</v-icon>
            </v-btn>
            <v-btn icon small class="flat-icon-btn" title="Next tip" @click="tip = tipNear(tip, 1)">
              <v-icon>mdi-chevron-right</v-icon>
            </v-btn>
          </div>
          <v-btn text color="primary" @click="tipOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="updateNoticeOpen" max-width="520">
      <v-card v-if="updateInfo">
        <v-card-title>A new version is available</v-card-title>
        <v-card-text class="pb-2">
          <p class="tip-message">
            <strong>Version {{ updateInfo.version }}</strong> is out; you have version {{ appVersion }}.
          </p>
          <p v-if="updateInfo.downloadUrl" class="tip-message">
            <a :href="updateInfo.downloadUrl" target="_blank" rel="noopener">Download for {{ updateInfo.system }}</a>
            <br>
            <span class="update-notice-file">{{ updateInfo.fileName }}<template v-if="updateInfo.size">, {{ Math.round(updateInfo.size / 1048576) }} MB</template></span>
          </p>
          <p v-if="!updateInfo.downloadUrl" class="tip-message">
            <a :href="updateInfo.releaseUrl" target="_blank" rel="noopener">Open the release page</a>
          </p>
          <div v-if="updateInfo.notes" class="update-notice-notes-header">
            <span class="update-notice-notes-title">Release notes</span>
            <a :href="updateInfo.releaseUrl" target="_blank" rel="noopener">View on GitHub</a>
          </div>
          <div v-if="updateInfo.notes" class="update-notice-notes" v-html="renderReleaseNotes(updateInfo.notes)"></div>
          <p class="tip-message update-notice-hint">
            Turn this off with "Notify me of new versions" on the Options tab.
          </p>
        </v-card-text>
        <v-card-actions>
          <v-btn text @click="skipUpdate">Skip this version</v-btn>
          <v-spacer></v-spacer>
          <v-btn text color="primary" @click="updateNoticeOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="tipsOffNoticeOpen" max-width="520">
      <v-card>
        <v-card-title>Tips are turned off</v-card-title>
        <v-card-text>
          <p class="tip-message">
            Turn them back on with "Show Tips at startup" on the Options tab.
          </p>
          <p class="tip-message">
            <a href="#" @click.prevent="goToStartupTipsSetting">Go to VCSGM Options</a>
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn text color="primary" @click="tipsOffNoticeOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-footer class="error-message" :style="{height: errorHeight + 'px', maxHeight: errorHeight + 'px'}">
      <div
        class="error-resize-handle"
        title="Drag to resize the error pane"
        @mousedown.prevent="startResizeError"
      ></div>
      <div class="console-log-tools">
        <v-btn
          icon
          small
          class="flat-icon-btn"
          title="Clear the log"
          :disabled="!compileLog.length && !errorStorage"
          @click="handleClearConsoleLog"
        >
          <v-icon>mdi-eraser</v-icon>
        </v-btn>
        <v-btn
          icon
          small
          class="flat-icon-btn"
          title="Save the log to a text file"
          :disabled="!compileLog.length && !errorStorage"
          @click="handleSaveConsoleLog"
        >
          <v-icon>mdi-export</v-icon>
        </v-btn>
      </div>
      <div class="error-scroll-wrapper" ref="errorScrollWrapper">
        <div class="error-console-content">
          <div
            v-for="(entry, index) in compileLog"
            :key="index"
            class="compile-log-line"
            :class="entry.level === 'error' ? 'compile-log-error' : 'compile-log-info'"
            :style="entry.level === 'stage' ? {fontWeight: 'bold'} : {}"
          ><span v-if="entry.html" v-html="entry.text"></span><template v-else>{{ entry.text }}</template></div>
          <pre v-if="errorStorage" v-html="errorStorage"></pre>
          <div v-if="errorStorage && errorBannerHighlight" class="error-banner-highlight" v-html="errorBannerHighlight"></div>
        </div>
      </div>
    </v-footer>
    <!-- Says so when a Harmony Cart is found (on start, when plugged in, or with the Harmony popup's Connect cart). -->
    <v-snackbar v-model="harmonyConnectedNotice" :timeout="4000" bottom>
      {{ harmonyConnectedText }}
      <template v-slot:action="{ attrs }">
        <v-btn text v-bind="attrs" @click="harmonyConnectedNotice = false">Close</v-btn>
      </template>
    </v-snackbar>
  </v-app>
</template>

<script>
import {appendCompileLogOnce, clearCompileLog, useColorblindModeStorage, useCompileLog, useConfigurationStorage, useDarkModeStorage, useDesaturateBlocklyColorsStorage, useErrorBannerHighlight, useErrorStorage,
  useAdaptiveFrameSkipStorage, useHideDescriptionTextStorage, useHideToolbarLabelsStorage, useHideSidebarStorage, useHideTopToolbarStorage, useShowStartupTipsStorage, useCheckForUpdatesStorage, useSkippedUpdateStorage, useStellaPathStorage, useSoundEffectsStorage,
  markSkipLoadLastProjectCheckOnce, useTitleScreenStorage, useBackgroundsStorage, usePicturesStorage} from './hooks/project';
import Vue from 'vue';
import {watch} from '@vue/composition-api';
import {BAND_PALETTE_FIELDS_7800, palettes7800FollowingProject, palettes7800ToFill} from './utils/sprite-7800';
import {BANDS_7800, bandPalettes7800FollowingProject} from './utils/bands-7800';
import {titleKernelImagesToPictures7800, titlePicturesToKernelImages} from './utils/title-pictures-7800';
import {buildRom, cancelBuild, useRomCapacity, useRomOutdated, useHasCompiledRom, useCompiledRomBytes,
  useBuildInProgress} from './hooks/rom';
import {restartEmulatorRom, safeWithGopher2600} from './hooks/emulator';
import {applyEmulatorConsole, describeLastCrash7800, is7800} from './hooks/rom-7800';
import {useLastLoadedRomBytes} from './hooks/rom-status';
import {useRemountKey} from './hooks/delete-history';
import {useEmulatorSettings, saveEmulatorSettings} from './hooks/emulator-settings';
import {escapeHtml} from './utils/build-error';
import {captureEmulatorScreenshot} from './utils/emulator-screenshot';
import {sanitizeForFilename} from './utils/file';
import {tvFrameLines, tvPictureLines} from './utils/tv-standard';
import {syncExamples} from './hooks/examples';
import {startGamepadInput} from './hooks/gamepad';
import {startTapHold} from './hooks/tap-hold';
import {syncSoundBanks} from './hooks/soundbanks';
import {syncVoicePresets} from './hooks/voicepresets';
import {loadLargeDictionary} from './hooks/largedictionary';
import {soundKernelNotice, syncSoundsToKernel} from './hooks/sound-kernel';

// The z-index of the dialogs (see the .v-dialog__content rule in the style): a scrim is kept under it.
const SCRIM_Z_LIMIT = 100000;
import {nextTip, tipNear} from './hooks/tips';
import {optionToReveal} from './hooks/option-reveal';
import KeyMappingDialog from './components/KeyMappingDialog.vue';
import EmulatorSettingsDialog from './components/EmulatorSettingsDialog.vue';
import DebugSettingsDialog from './components/DebugSettingsDialog.vue';
import HarmonyCartDialog from './components/HarmonyCartDialog.vue';
import PaletteImportDialog7800 from './components/PaletteImportDialog7800.vue';
import {ensureHarmonyArmFile, harmonyReadyFor, useHarmonyArmFiles, useHarmonyCart, watchForHarmonyCart} from './hooks/harmony-cart';
import {harmonyArmFileFor} from './utils/harmony-rom';
import {harmonyCartText} from './utils/harmony-serial';
import {isPxe} from './utils/pxe';
import {useDebugVariables, useDebugTitleLoop, useDebugIdle7800} from './hooks/debug-symbols';
import pkg from '../package.json';
import {checkForUpdate, renderReleaseNotes} from './utils/update-check';
const {productName, version} = pkg;

// Below this fraction of the bank's usable space remaining, the capacity
// display switches to a warning color.
const ROM_CAPACITY_LOW_THRESHOLD = 0.1;

// The emulator's canvas has a fixed resolution (the picture it renders, known after its first frame), so it is scaled with a
// CSS transform to fit (emulatorScaleStyle, updateEmulatorScale).
const EMULATOR_DEFAULT_WIDTH = 256;
const EMULATOR_MIN_WIDTH = 200;
const EMULATOR_MAX_WIDTH = 900;
// Keep enough room for the editor when dragging on smaller screens.
const EDITOR_MIN_WIDTH = 320;
const EMULATOR_WIDTH_KEY = 'vcs-game-maker.emulatorWidth';
// The left sidebar is either wide (names beside the icons) or a narrow bar with each name under its icon.
// Expert mode takes the names away, which leaves just the icons.
const SIDEBAR_MAX_WIDTH = 200;
const SIDEBAR_MIN_WIDTH = 64;
const SIDEBAR_ICONS_ONLY_WIDTH = 56;
// Dragging the edge left of this makes the sidebar narrow, right of it wide.
const SIDEBAR_STACKED_WIDTH = 136;
const SIDEBAR_WIDTH_KEY = 'vcs-game-maker.sidebarWidth';
// Whether the emulator drawer is shown at all - separate from emulatorWidth
// (which only ever remembers its width while visible), so hiding it to free
// up space for the block editor survives a reload instead of resetting
// every time.
const EMULATOR_VISIBLE_KEY = 'vcs-game-maker.emulatorVisible';
// Matches the footer's old fixed "max-height: 7em" (at the default 16px root
// font size) as the default/minimum, so an unresized pane looks the same as
// before this was made resizable.
const ERROR_DEFAULT_HEIGHT = 112;
const ERROR_MIN_HEIGHT = 112;
// Leaves at least this much of the window for everything else (toolbar, main
// content) when dragging the error pane very tall.
const ERROR_MIN_REMAINING_HEIGHT = 150;
const ERROR_HEIGHT_KEY = 'vcs-game-maker.errorHeight';
// How long to keep waiting for the emulator canvas to lay out before giving
// up. A timer is used rather than an animation frame so this still settles
// when the window is in the background.
const EMULATOR_MEASURE_RETRIES = 60;
const EMULATOR_MEASURE_INTERVAL = 50;
// How often checkEmulatorCanvas looks for a vanished/mis-sized emulator canvas.
const EMULATOR_WATCHDOG_INTERVAL = 1000;

// The Variables panel's lists in slot order (they come in the order they were reserved): localeCompare with numeric, so var2
// comes before var10.
const sortByAssignmentSlot = (assignments) =>
  [...assignments].sort((a, b) => a.slot.localeCompare(b.slot, undefined, {numeric: true}));

const readStoredWidth = () => {
  const stored = parseInt(localStorage.getItem(EMULATOR_WIDTH_KEY), 10);
  return Number.isFinite(stored) ? stored : EMULATOR_DEFAULT_WIDTH;
};

const readStoredSidebarWidth = () => {
  const stored = parseInt(localStorage.getItem(SIDEBAR_WIDTH_KEY), 10);
  return Number.isFinite(stored) && stored < SIDEBAR_STACKED_WIDTH ? SIDEBAR_MIN_WIDTH : SIDEBAR_MAX_WIDTH;
};

const readStoredErrorHeight = () => {
  const stored = parseInt(localStorage.getItem(ERROR_HEIGHT_KEY), 10);
  return Number.isFinite(stored) ? stored : ERROR_DEFAULT_HEIGHT;
};

// Stored as the raw string "false" (not JSON-encoded) - same convention as
// useLoadLastProjectStorage in hooks/project.js. Anything else, including
// never having been set, means "visible" (the default).
const readStoredEmulatorVisible = () => localStorage.getItem(EMULATOR_VISIBLE_KEY) !== 'false';

// The name the debug info gives to the byte it reads to tell when the Title Screen Kernel runs (the one with the title loop's flag).
const TITLE_KERNEL_WATCH_NAME = '__titleKernelRunning';
// (The lines in a frame, and the most a kernel draws, are the TV standard's: see tvFrameLines and tvPictureLines.)

export default {
  components: {KeyMappingDialog, EmulatorSettingsDialog, DebugSettingsDialog, HarmonyCartDialog, PaletteImportDialog7800},
  data: () => ({
    drawer: null,
    harmonyConnectedNotice: false,
    harmonyConnectedText: '',
    emulatorWidth: readStoredWidth(),
    emulatorToolbarWrapped: false,
    sidebarWidth: readStoredSidebarWidth(),
    resizingSidebar: false,
    emulatorVisible: readStoredEmulatorVisible(),
    emulatorScale: 1,
    emulatorHeight: null,
    debugInfo: null,
    resizing: false,
    errorHeight: readStoredErrorHeight(),
    resizingError: false,
    building: false,
    launchingStella: false,
    // Front-panel switch state. Power defaults on (matches the previous
    // Javatari preview always being "on"); the rest default to real Atari
    // 2600 power-on defaults (Color, both difficulties set to "A"/pro).
    emulatorPoweredOn: true,
    emulatorColorMode: true,
    emulatorLeftDifficultyPro: true,
    emulatorRightDifficultyPro: true,
  }),
  setup() {
    const errorStorage = useErrorStorage();
    const soundEffectsRef = useSoundEffectsStorage();
    const configurationRef = useConfigurationStorage();
    const syncSounds = () => syncSoundsToKernel(soundEffectsRef, configurationRef.value || {});
    // The palettes of the title screen on the second console: all 24 colors kept, copied from the project's when it has none or a
    // color is taken away (palettes7800ToFill). Each background's: only the colors its card sets, the others the project's
    // (palettes7800FollowingProject), its band palettes the same (bandPalettes7800FollowingProject).
    // The title graphics (48x1, 48x2, 96x2) are pictures on the second console, and back on the 2600 the graphics they were
    // (utils/title-pictures-7800.js).
    const titleScreenRef = useTitleScreenStorage();
    const backgroundsRef = useBackgroundsStorage();
    const picturesRef = usePicturesStorage();
    // (The pictures too: a project opened puts its pictures in after its title.)
    watch(() => [configurationRef.value, titleScreenRef.value, backgroundsRef.value, picturesRef.value], ([config, title, backgroundsData]) => {
      if (!is7800(config)) {
        const back = titlePicturesToKernelImages(title);
        if (back) titleScreenRef.value = back;
        return;
      }
      const colors = palettes7800ToFill(config, title);
      if (colors) titleScreenRef.value = {...title, palettes7800: colors};
      const made = titleKernelImagesToPictures7800(config, titleScreenRef.value, picturesRef.value);
      if (made) {
        picturesRef.value = made.pictures;
        titleScreenRef.value = made.title;
      }
      // (Set on the background objects the editors hold, so their selection stays.)
      const list = backgroundsData && Array.isArray(backgroundsData.backgrounds) ? backgroundsData.backgrounds : [];
      let filled = false;
      list.forEach((background) => {
        const kept = palettes7800FollowingProject(config, background);
        if (kept) {
          if (kept.length) Vue.set(background, 'palettes7800', kept);
          else Vue.delete(background, 'palettes7800');
          filled = true;
        }
        // (The band palettes its card sets, the same way: only the colors apart from the project's band colors.)
        BANDS_7800.forEach((band) => {
          const keptBand = bandPalettes7800FollowingProject(config, background, band);
          if (!keptBand) return;
          if (keptBand.length) Vue.set(background, BAND_PALETTE_FIELDS_7800[band], keptBand);
          else Vue.delete(background, BAND_PALETTE_FIELDS_7800[band]);
          filled = true;
        });
      });
      if (filled) backgroundsRef.value = backgroundsData;
    }, {immediate: true});
    console.info('Text', version);
    return {
      viewRemountKey: useRemountKey(),
      emulatorSettings: useEmulatorSettings(), debugSymbols: useDebugVariables(), debugTitleLoop: useDebugTitleLoop(), debugIdle7800: useDebugIdle7800(),
      errorStorage, errorBannerHighlight: useErrorBannerHighlight(),
      compileLog: useCompileLog(), romOutdated: useRomOutdated(), romCapacity: useRomCapacity(),
      hasCompiledRom: useHasCompiledRom(), compiledRomBytes: useCompiledRomBytes(), lastLoadedRomBytes: useLastLoadedRomBytes(),
      harmonyCart: useHarmonyCart(), harmonyArmFiles: useHarmonyArmFiles(),
      buildInProgress: useBuildInProgress(),
      productName, version, hideDescriptionTextStorage: useHideDescriptionTextStorage(),
      hideToolbarLabelsStorage: useHideToolbarLabelsStorage(),
      hideSidebarStorage: useHideSidebarStorage(),
      hideTopToolbarStorage: useHideTopToolbarStorage(),
      desaturateAppColorsStorage: useDesaturateBlocklyColorsStorage(),
      darkModeStorage: useDarkModeStorage(),
      colorblindModeStorage: useColorblindModeStorage(),
      adaptiveFrameSkipStorage: useAdaptiveFrameSkipStorage(),
      configurationStorage: useConfigurationStorage(),
      soundKernelNotice, soundEffectsStorage: soundEffectsRef, syncSounds,
      romSaveMenuOpen: false,
      showStartupTipsStorage: useShowStartupTipsStorage(), tipOpen: false, tip: null, tipDontShowAgain: false,
      tipNear, tipsOffNoticeOpen: false,
      checkForUpdatesStorage: useCheckForUpdatesStorage(), skippedUpdateStorage: useSkippedUpdateStorage(),
      updateInfo: null, updateNoticeOpen: false, appVersion: version,
      stellaPathStorage: useStellaPathStorage(),
    };
  },
  mounted() {
    // Looks for a Harmony Cart now and whenever a USB serial port is plugged in (the Write ROM popup's developer mode).
    watchForHarmonyCart();
    // A different tip shows on every start while the startup tips setting is on.
    if (this.showStartupTipsStorage) {
      this.tip = nextTip();
      this.tipOpen = !!this.tip;
    }
    this.lookForNewVersion();
    this.keepScrimsBelowDialogs();
    // Once per page load: fetch new/changed example projects (see hooks/examples.js).
    syncExamples();
    syncSoundBanks();
    syncVoicePresets();
    loadLargeDictionary();
    this.attachEmulator();
    this.applyAdaptiveFrameSkip();
    this.stopGamepadInput = startGamepadInput();
    this.stopTapHold = startTapHold();
    this.$vuetify.theme.dark = this.darkMode;
    window.addEventListener('resize', this.handleWindowResize);
    window.addEventListener('gopher2600-ready', this.handleGopher2600Ready);
    window.addEventListener('emulator-debug', this.handleEmulatorDebug);
    window.addEventListener('emulator-pxe-overrun', this.handlePxeOverrun);
    window.addEventListener('emulator-crash', this.handleEmulatorCrash);
    window.addEventListener('emulator-load-error', this.handleEmulatorLoadError);
    this.sendDebugWatch();
    this.emulatorWatchdogTimer = window.setInterval(this.checkEmulatorCanvas, EMULATOR_WATCHDOG_INTERVAL);
  },
  beforeDestroy() {
    if (this.scrimObserver) this.scrimObserver.disconnect();
    this.stopResize();
    if (this.stopGamepadInput) this.stopGamepadInput();
    if (this.stopTapHold) this.stopTapHold();
    window.clearInterval(this.emulatorWatchdogTimer);
    window.removeEventListener('resize', this.handleWindowResize);
    window.removeEventListener('gopher2600-ready', this.handleGopher2600Ready);
    window.removeEventListener('emulator-debug', this.handleEmulatorDebug);
    window.removeEventListener('emulator-pxe-overrun', this.handlePxeOverrun);
    window.removeEventListener('emulator-crash', this.handleEmulatorCrash);
    window.removeEventListener('emulator-load-error', this.handleEmulatorLoadError);
    if (this.emulatorResizeObserver) {
      this.emulatorResizeObserver.disconnect();
      this.emulatorResizeObserver = null;
    }
  },
  computed: {
    // Hiding the toolbar labels (an Expert mode option) leaves only the icons; otherwise the width the user dragged it to.
    effectiveSidebarWidth() {
      // The narrow sidebar is as wide as the icons-only one in Expert mode, where there is no color bar to leave room for.
      return (this.hideToolbarLabels || (this.hideDescriptionText && this.sidebarStacked)) ? SIDEBAR_ICONS_ONLY_WIDTH : this.sidebarWidth;
    },
    sidebarStacked() {
      return !this.hideToolbarLabels && this.sidebarWidth < SIDEBAR_STACKED_WIDTH;
    },
    // The names of the left and top toolbars are only hidden while Expert mode is on, whatever the switch under it was left at.
    hideToolbarLabels() {
      return this.hideDescriptionText && !!this.hideToolbarLabelsStorage;
    },
    // Expert mode (Configuration.vue; an app setting, not the project's): a class on v-app that hides every hint (app-layout.css).
    hideDescriptionText() {
      // (A computed returned from setup(): already unwrapped here.)
      return !!this.hideDescriptionTextStorage;
    },
    // Same auto-unwrapping reasoning as hideDescriptionText just above - see
    // Configuration.vue's "Hide left toolbar" switch/
    // useHideSidebarStorage's  comment in hooks/project.js.
    hideSidebar() {
      return !!this.hideSidebarStorage;
    },
    hideTopToolbar() {
      return !!this.hideTopToolbarStorage;
    },
    // Soft Colors (the blocks are muted by it too: BlocklyComponent.vue's parseBlockColour patch): a class on v-app, so the tabs'
    // colors are muted with them.
    desaturateAppColors() {
      return !!this.desaturateAppColorsStorage;
    },
    // Dark Mode: a class on v-app (.dark-mode); how it recolors the app: styles/app-surfaces.css, its first rules.
    darkMode() {
      return !!this.darkModeStorage;
    },
    colorblindMode() {
      return !!this.colorblindModeStorage;
    },
    // Same "window.electronAPI's mere presence" check as Configuration.vue's
    // isElectron - see preload.js's  comment. Gates the "Test in
    // Stella" button's very existence (not just whether it's enabled),
    // since a plain web build has no way to launch a local program at all.
    isElectron() {
      return !!window.electronAPI;
    },
    // Whether the Write ROM button shows (a cart connected, the ROM's bankswitch file added; never for PXE). Reads harmonyCart
    // and harmonyArmFiles so it updates when either changes.
    harmonyReady() {
      if (this.console7800 || this.harmonyDisabledReason || !this.harmonyCart || !this.harmonyArmFiles) return false;
      return harmonyReadyFor(this.compiledRomBytes ? this.compiledRomBytes.output : null, this.configurationStorage || {});
    },
    // The bankswitch file the built ROM needs, while a cart is there (null when none or no cart).
    harmonyArmWanted() {
      const rom = this.compiledRomBytes ? this.compiledRomBytes.output : null;
      if (this.console7800 || !this.harmonyCart || !rom) return null;
      try {
        return harmonyArmFileFor(rom, this.configurationStorage || {});
      } catch (e) {
        return null;
      }
    },
    // PXE projects do not run on a Harmony Cart. (An Atari 7800 project's popup is the Concerto's; the Write ROM button stays hidden.)
    harmonyDisabledReason() {
      return isPxe(this.configurationStorage) ? 'PXE ROMs do not run on a Harmony Cart' : '';
    },
    // An Atari 7800 project (Options tab: Console): its ROM is an .a78, and Stella and the Harmony Cart are for the 2600.
    console7800() {
      return is7800(this.configurationStorage);
    },
    // The debug info comes from 6502.ts, and from the 7800 emulators (JS7800 and test7800).
    debugAvailable() {
      if (this.console7800) return true;
      return this.emulatorSettings.backend === 'stellerator';
    },
    debugText() {
      const info = this.debugInfo;
      if (!info) return '';
      const hex = (value, digits) => value.toString(16).toUpperCase().padStart(digits, '0');
      // P is shown as the flag letters that are set (N V - B D I Z C).
      const flagLetters = [[128, 'N'], [64, 'V'], [16, 'B'], [8, 'D'], [4, 'I'], [2, 'Z'], [1, 'C']]
          .map(([bit, letter]) => (info.flags & bit ? letter : '.')).join('');
      return `PC $${hex(info.pc, 4)}  A $${hex(info.a, 2)}  X $${hex(info.x, 2)}  Y $${hex(info.y, 2)}` +
        `  S $${hex(info.s, 2)}  ${flagLetters}\n` +
        // The scanlines the kernel draws (VBLANK off) out of the most a kernel can draw: the picture of the TV standard (192 lines on NTSC,
        // 228 on PAL), when the emulator counts them.
        // (The 7800 emulator sends the lines of its frame, and the CPU cycles Maria took for its DMA.)
        (info.dmaCycles !== undefined ? `Scanlines ${info.scanlines}` :
          info.kernelLines === undefined ? `Scanlines ${info.scanlines} of ${tvFrameLines(this.configurationStorage || {})}` :
            `Scanlines ${info.kernelLines} of ${tvPictureLines(this.configurationStorage || {})} max`) +
        `  Frame ${info.frame}\n` +
        (info.dmaCycles !== undefined ?
          `CPU busy ${info.busyCycles} of ${info.cpuCycles} cycles/frame\nMaria DMA ${info.dmaCycles} cycles/frame` :
          info.busyCycles === null ?
          `CPU cycles/frame ${info.cpuCycles}` :
          `CPU busy ${info.busyCycles} of ${info.cpuCycles} cycles/frame`);
    },
    // The watched variables' values as table rows, a few to a row: a cell is a name and its value in decimal
    // with hex beside it.
    debugVariableRows() {
      const reported = (this.debugInfo && this.debugInfo.variables) || [];
      // The Title Screen Kernel is running while the title loop's flag bit is set (see titleKernelLoopFlag in generators/bbasic.js).
      const loopBit = this.debugTitleLoop ? this.debugTitleLoop.bit : 7;
      const titleRunning = reported.some(([name, value]) => name === TITLE_KERNEL_WATCH_NAME && ((value >> loopBit) & 1));
      // A variable the title screen shares a slot with goes by the title screen's name while the kernel runs and
      // by the game's name the rest of the time.
      const shown = new Map();
      reported.filter(([name]) => name !== TITLE_KERNEL_WATCH_NAME).forEach(([name, value]) => {
        const symbol = this.debugSymbols.find((entry) => entry.name === name) || {};
        const displayName = titleRunning && symbol.sharedWith && symbol.sharedWith.length ? symbol.sharedWith[0] :
          !titleRunning && symbol.hostName ? symbol.hostName : name;
        if (!shown.has(displayName)) shown.set(displayName, value);
      });
      const variables = [...shown.entries()];
      if (!variables.length) return [];
      const columns = variables.length > 6 ? 3 : variables.length > 1 ? 2 : 1;
      const cells = variables.map(([name, value]) => ({
        name,
        text: `${value} ($${value.toString(16).toUpperCase().padStart(2, '0')})`,
      }));
      const rows = [];
      for (let i = 0; i < cells.length; i += columns) rows.push(cells.slice(i, i + columns));
      return rows;
    },
    // Names picked in the debug settings, with the address the last build gave each.
    debugWatch() {
      const chosen = this.emulatorSettings.debugVariables || [];
      const watch = this.debugSymbols.filter(({name}) => chosen.includes(name)).map(({name, address}) => ({name, address}));
      // The byte with the title loop's flag also goes along, to tell when the Title Screen Kernel is running.
      const titleFlag = this.debugTitleLoop && this.debugSymbols.find(({name}) => name === this.debugTitleLoop.name);
      return watch.length && titleFlag ? [...watch, {name: TITLE_KERNEL_WATCH_NAME, address: titleFlag.address}] : watch;
    },
    emulatorScaleStyle() {
      return {
        '--emulator-scale': this.emulatorScale,
        'height': this.emulatorHeight === null ? null : `${this.emulatorHeight}px`,
      };
    },
    // The DPC+ kernel's display RAM that nothing in the project has taken, as text.
    romDpcPlusRamItems() {
      return (this.romCapacity && this.romCapacity.dpcPlusRamItems) || [];
    },
    romDpcPlusRamText() {
      const free = this.romCapacity && this.romCapacity.dpcPlusRamFree;
      return free === undefined || free === null ? '' : `${free.toLocaleString()} bytes free`;
    },
    // The bytes free in every bank of the ROM size (the last build's, as the Update ROM button); the "low" warning is bank 1's, the
    // bank with the project's main part.
    romCapacityText() {
      const capacity = this.romCapacity;
      if (!capacity) return '';
      return `${capacity.total.freeBytes.toLocaleString()} bytes free`;
    },
    romSpaceLines7800() {
      return (this.romCapacity && this.romCapacity.lines7800) || [];
    },
    // Feeds the progress bar right under the "bytes free" line above -
    // same total-across-every-bank figure that text is already built from,
    // just expressed as a 0-100 percentage instead of a byte count.
    romCapacityPercentFilled() {
      const capacity = this.romCapacity;
      if (!capacity || !capacity.total.usableBytes) return 0;
      const used = capacity.total.usableBytes - capacity.total.freeBytes;
      return (used / capacity.total.usableBytes) * 100;
    },
    // Plain text that can be selected and copied (for a bug report), not a title tooltip.
    romCapacitySummary() {
      const capacity = this.romCapacity;
      if (capacity && capacity.console7800) {
        // (A bankswitched 7800 size: the program goes in bank 1's main area only, whatever the size.)
        return capacity.banked && capacity.program ?
          `${capacity.program.freeBytes.toLocaleString()} bytes free for the program (the main area of bank 1, where the game's code goes)` : '';
      }
      if (!capacity) return '';
      const totalUsed = capacity.total.usableBytes - capacity.total.freeBytes;
      const bank1Used = capacity.bank1.usableBytes - capacity.bank1.freeBytes;
      return `${totalUsed.toLocaleString()} of ${capacity.total.usableBytes.toLocaleString()} bytes used ` +
        `across every bank (bank 1, which always holds your main code, is ` +
        `${bank1Used.toLocaleString()} of ${capacity.bank1.usableBytes.toLocaleString()} used)`;
    },
    // Variable slots used (hooks/rom.js computeVariableUsage), apart from the bytes: they can run out first. The Superchip part
    // only when it is on (not "0 of 0").
    romVariablesSummary() {
      const usage = this.romCapacity && this.romCapacity.variableUsage;
      if (!usage) return '';
      const parts = [`${usage.letters.used} of ${usage.letters.available} letters`];
      // A 7800 build (see B7800.variableDims): the letters, then var0-var99, then the RAM from $2200.
      if (usage.varSlots) parts.push(`${usage.varSlots.used} of ${usage.varSlots.available} var slots`);
      if (usage.extraRam && usage.extraRam.used) {
        parts.push(`${usage.extraRam.used.toLocaleString()} of ${usage.extraRam.available.toLocaleString()} bytes of extra RAM`);
      }
      // (A 7800 ROM size with RAM on the cartridge: the variables past the console's RAM.)
      if (usage.cartRam && usage.cartRam.used) {
        parts.push(`${usage.cartRam.used.toLocaleString()} of ${usage.cartRam.available.toLocaleString()} bytes of cartridge RAM`);
      }
      if (usage.superchip.available) parts.push(`${usage.superchip.used} of ${usage.superchip.available} Superchip RAM`);
      // The Superchip's r/w pool (128 bytes), apart from the "Superchip RAM" above (which shares the letters' budget).
      if (usage.superchipRw.available) {
        parts.push(`${usage.superchipRw.used} of ${usage.superchipRw.available} Superchip read/write vars`);
      }
      // DPC+'s own always-on bonus RAM pool (var0-var8 - see
      // computeVariableUsage's own comment in hooks/rom.js) - no toggle to
      // gate on, so this simply doesn't show for non-DPC+ builds (available
      // is 0 then), same convention as the Superchip clauses above.
      if (usage.dpcPlus.available) {
        parts.push(`${usage.dpcPlus.used} of ${usage.dpcPlus.available} DPC+ bonus RAM (${usage.dpcPlus.available - usage.dpcPlus.used} bytes free)`);
      }
      // Variables that did not fit anywhere else and went in the display memory (DPC+ only, see displayRamVars in generators/bbasic.js).
      if (usage.displayRam && usage.displayRam.used) parts.push(`${usage.displayRam.used} in Display RAM`);
      return `${parts.join(', ')} used.`;
    },
    // The system variables (player0frame, newbackground...: SYSTEM_VARIABLES in generators/bbasic.js), a list apart from the user
    // and block variables below, which are counted against the pool ("X of 14"; the system variables' letters are not in it).
    romSystemVariableAssignments() {
      const usage = this.romCapacity && this.romCapacity.variableUsage;
      return sortByAssignmentSlot((usage && usage.systemAssignments) || []);
    },
    // The pool's slots by who took them: the blocks' variables and the user's (isUserVariable), letters first, then the Superchip
    // slots, each sorted (sortByAssignmentSlot).
    romBlockVariableAssignments() {
      return this.romVariableAssignmentsByOwner(false);
    },
    romUserVariableAssignments() {
      return this.romVariableAssignmentsByOwner(true);
    },
    // Each bank's free bytes and contents (computeRomCapacity perBank, computeBankContents): the total can look roomy while the bank
    // a relocated part needs is nearly full.
    romCapacityBanks() {
      const capacity = this.romCapacity;
      if (!capacity || !capacity.perBank || !capacity.perBank.length) return [];
      return capacity.perBank.map((bank, i) => ({
        number: i + 1,
        freeText: `${bank.freeBytes.toLocaleString()} free`,
        contents: this.bankContentsParts(i + 1),
      }));
    },
    // Drives the "bytes free" text turning red, and the capacity bar's
    // red tier (see romCapacityBarColor) - keyed off the TOTAL across every
    // bank (matching what "bytes free" itself already shows), at the user's
    // explicit request, rather than bank 1 specifically.
    romCapacityLow() {
      const capacity = this.romCapacity;
      if (!capacity || !capacity.total.usableBytes) return false;
      // (A 7800 build runs out where the program goes first: bank 1's main area in a bankswitched size.)
      const room = capacity.console7800 && capacity.program ? capacity.program : capacity.total;
      return room.freeBytes / room.usableBytes < ROM_CAPACITY_LOW_THRESHOLD;
    },
    // Red when nearly full (romCapacityLow, as the bytes free line), orange past 80%, else the primary blue.
    romCapacityBarColor() {
      if (this.romCapacityLow) return 'red';
      if (this.romCapacityPercentFilled > 80) return 'warning';
      return 'primary';
    },
  },
  watch: {
    // With a cart there and a ROM built, the ROM's bankswitch file is fetched if it is missing, so Write ROM can show.
    harmonyArmWanted(name) {
      if (name) ensureHarmonyArmFile(name);
    },
    // A Harmony Cart found (or found on another port): the notice at the bottom of the window.
    harmonyCart(cart, before) {
      if (!cart || (before && before.port === cart.port)) return;
      this.harmonyConnectedText = `Harmony Cart connected (${harmonyCartText(cart)}).`;
      this.harmonyConnectedNotice = true;
    },
    // Closing the tip popup with the checkbox ticked turns the startup tips setting off.
    tipOpen(open) {
      if (open || !this.tipDontShowAgain) return;
      this.showStartupTipsStorage = false;
      this.tipDontShowAgain = false;
      // Opened once the tip popup and its dark backdrop have finished fading out, or the notice opens beneath them.
      setTimeout(() => {
        this.tipsOffNoticeOpen = true;
      }, 400);
    },
    // Sounds follow the kernel: Standard sounds become DPC+ sounds when DPC+ is chosen (and back again), including
    // sounds that arrive from an imported project or sound bank.
    // The emulator page runs the console's emulator (the 7800 one for a 7800 project).
    'configurationStorage.console': {
      immediate: true,
      handler() {
        applyEmulatorConsole(this.configurationStorage || {});
      },
    },
    'configurationStorage.kernel': {
      immediate: true,
      handler() {
        this.syncSounds();
      },
    },
    // (PXE, a DPC+ kernel with no sound chip: its sounds are Standard sounds, see syncSoundsToKernel.)
    'configurationStorage.pxe'() {
      this.syncSounds();
    },
    // (The second console's POKEY sound option: its sounds get the chip's settings, see syncSoundsToKernel.)
    'configurationStorage.pokeySound'() {
      this.syncSounds();
    },
    'soundEffectsStorage': {
      deep: true,
      handler() {
        this.syncSounds();
      },
    },
    // The addresses come from the last build, so a new build or a new choice sends the list again.
    debugWatch() {
      this.sendDebugWatch();
    },
    debugIdle7800() {
      this.sendDebugWatch();
    },
    // The Options tab's adaptive frame skipping, passed on to the emulator whenever it changes.
    'adaptiveFrameSkipStorage'() {
      this.applyAdaptiveFrameSkip();
    },
    // Vuetify's dark theme (see the .dark-mode CSS comment).
    darkMode(value) {
      this.$vuetify.theme.dark = value;
    },
    emulatorWidth() {
      // Wait for the drawer's new width to reach the DOM before measuring.
      this.$nextTick(this.updateEmulatorScale);
    },
    emulatorVisible(value) {
      localStorage.setItem(EMULATOR_VISIBLE_KEY, value ? 'true' : 'false');
      // Measured again once shown (updateEmulatorScale retries if the drawer is still sliding in).
      if (value) this.$nextTick(this.updateEmulatorScale);
    },
    // The console follows its newest line during a build (compileLog is a new array at every line, so this fires for each).
    compileLog() {
      this.$nextTick(this.scrollErrorConsoleToBottom);
    },
    // Same reasoning as compileLog above - a build's  final failure
    // message renders through this separate ref (see errorStorage's
    // comment in hooks/project.js), not as another compileLog line.
    errorStorage() {
      this.$nextTick(this.scrollErrorConsoleToBottom);
    },
  },
  methods: {
    // Vuetify puts the dark scrim of a dialog just under the highest menu or dialog open at that moment, and the dialogs and menus have fixed,
    // very high z-indexes (see the .v-dialog__content rule below), so a dialog opened over a menu got a scrim above itself. A scrim that
    // would be that high is kept just under the dialogs; the scrims of the sidebars are far lower and are left as they are.
    keepScrimsBelowDialogs() {
      const clamp = () => {
        document.querySelectorAll('.v-overlay').forEach((overlay) => {
          if ((parseInt(overlay.style.zIndex, 10) || 0) >= SCRIM_Z_LIMIT) overlay.style.zIndex = String(SCRIM_Z_LIMIT - 1);
        });
      };
      this.scrimObserver = new MutationObserver(clamp);
      this.scrimObserver.observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['style']});
      clamp();
    },
    // The desktop app (only: the web version is always the newest one) looks at the newest release when it starts and, when it is newer
    // than this version and not one the user skipped, shows the notice with the download for this system.
    async lookForNewVersion() {
      const api = window.electronAPI;
      if (!api || !this.checkForUpdatesStorage) return;
      const update = await checkForUpdate({currentVersion: version, platform: api.platform, arch: api.arch});
      if (!update || this.skippedUpdateStorage === update.version) return;
      this.updateInfo = update;
      this.updateNoticeOpen = true;
    },
    renderReleaseNotes,
    skipUpdate() {
      if (this.updateInfo) this.skippedUpdateStorage = this.updateInfo.version;
      this.updateNoticeOpen = false;
    },
    // The link in the notice that follows turning tips off: opens the Options tab at the switch that turns them on.
    goToStartupTipsSetting() {
      this.tipsOffNoticeOpen = false;
      optionToReveal.value = 'show-startup-tips-option';
      if (this.$route.path !== '/configuration') this.$router.push('/configuration');
    },
    // Shared by romBlockVariableAssignments/romUserVariableAssignments above -
    // a plain method (not two near-identical computeds) since the only
    // difference between them is which side of isUserVariable they keep.
    romVariableAssignmentsByOwner(isUserVariable) {
      const usage = this.romCapacity && this.romCapacity.variableUsage;
      if (!usage) return [];
      const matches = (assignment) => !!assignment.isUserVariable === isUserVariable;
      return [
        ...sortByAssignmentSlot((usage.letterAssignments || []).filter(matches)),
        // (A 7800 build's var0-var99, then its RAM from $2200, already in address order.)
        ...sortByAssignmentSlot((usage.varSlotAssignments || []).filter(matches)),
        ...(usage.extraRamAssignments || []).filter(matches),
        ...(usage.cartRamAssignments || []).filter(matches),
        ...sortByAssignmentSlot((usage.superchipAssignments || []).filter(matches)),
        ...sortByAssignmentSlot((usage.dpcPlusAssignments || []).filter(matches)),
        ...sortByAssignmentSlot((usage.displayRamAssignments || []).filter(matches)),
        // Superchip's  r/w pool (see computeVariableUsage's  comment
        // in hooks/rom.js) - every entry here is isUserVariable: false, so
        // this only ever contributes to the block list, never the user one,
        // matching this pool's "never offered to the user" design.
        ...sortByAssignmentSlot((usage.superchipRwAssignments || []).filter(matches)),
      ];
    },
    // The console to its newest line (called after $nextTick, once the line is in the DOM).
    scrollErrorConsoleToBottom() {
      const el = this.$refs.errorScrollWrapper;
      if (!el) return;
      el.scrollTop = el.scrollHeight;
    },
    // One bank's contents (hooks/rom.js computeBankContents) as {label, names} for each kind, so the template can bold the label;
    // empty for an empty bank.
    bankContentsParts(bankNumber) {
      const contents = this.romCapacity && this.romCapacity.bankContents && this.romCapacity.bankContents[bankNumber];
      if (!contents) return [];
      const groups = [
        ['Events', contents.events],
        ['Backgrounds', contents.backgrounds],
        ['Player 0', contents.player0Sprites],
        ['Player 1', contents.player1Sprites],
        ['Music', contents.music],
        ['Subroutines', contents.subroutines],
        ['Functions', contents.functions],
        ['Data tables', contents.dataTables],
        ['Sound', contents.soundEffects],
      ];
      const parts = (contents.fixed || []).map((label) => ({label, names: ''}));
      groups.filter(([, names]) => names.length).forEach(([label, names]) => parts.push({label, names: names.join(', ')}));
      // First in its bank's list, ahead of everything else in it.
      if (contents.titleScreenKernel) parts.unshift({label: 'Title Screen Kernel', names: ''});
      if (contents.textMinikernel) parts.push({label: 'Text Minikernel', names: ''});
      if (contents.bankOverhead) parts.push({label: 'Bank switching overhead', names: ''});
      return parts;
    },
    // The canvas is in public/index.html from the start (tools/gopher2600-wasm): moved into this component's container once, and its
    // size observed.
    sendDebugWatch() {
      safeWithGopher2600((gopher2600) => {
        if (typeof gopher2600.setDebugWatch === 'function') gopher2600.setDebugWatch(this.debugWatch);
        if (typeof gopher2600.setDebugIdle7800 === 'function') gopher2600.setDebugIdle7800(this.debugIdle7800);
      });
    },
    handleToggleDebugOverlay() {
      this.debugInfo = null;
      saveEmulatorSettings({...this.emulatorSettings, debugOverlay: !this.emulatorSettings.debugOverlay});
    },
    handleEmulatorDebug(event) {
      if (this.emulatorSettings.debugOverlay) this.debugInfo = event.detail;
    },
    // The 6502.ts emulator found a PXE frame whose game code takes longer than a cartridge gives it (tools/stellerator/pxe/CartridgePXE.js):
    // a line in the build log, once.
    handlePxeOverrun(event) {
      if (event.detail) appendCompileLogOnce(String(event.detail), 'warning');
    },
    // The second console's game crashed in the emulator (7800basic's yellow or red screen): what and where, in the build log.
    handleEmulatorCrash(event) {
      const text = event.detail ? describeLastCrash7800(event.detail) : '';
      if (text) appendCompileLogOnce(text, 'error');
    },
    // test7800 (the second 7800 emulator) did not take the ROM, e.g. with a Cartridge type in the Emulator Settings the ROM is not.
    handleEmulatorLoadError(event) {
      if (event.detail) appendCompileLogOnce(`test7800 could not start the ROM: ${event.detail}. Check the Cartridge type in the Emulator Settings.`, 'error');
    },
    attachEmulator() {
      const container = document.getElementById('gopher2600-target-container');
      // Falls back to the remembered element: if the canvas was ever removed
      // from the page along with a re-rendered container, it can't be found
      // by id any more but is still there to put back.
      const screen = document.getElementById('gopher2600-screen') || this.emulatorScreenEl ||
        window.gopher2600ScreenElement;
      if (!container || !screen) return;
      this.emulatorScreenEl = screen;
      container.appendChild(screen);
      screen.style.display = '';
      this.observeEmulatorSize(container, screen);
      this.updateEmulatorScale();
    },
    // A safety net for the emulator canvas vanishing (seen after a refresh, cause unknown): once a second, checks the canvas is in
    // its container and shown and the container's height matches the scaled canvas, fixes what is off, and logs it.
    checkEmulatorCanvas() {
      const container = document.getElementById('gopher2600-target-container');
      const screen = document.getElementById('gopher2600-screen') || this.emulatorScreenEl ||
        window.gopher2600ScreenElement;
      if (!container || !screen || !container.clientWidth || document.hidden) return;
      const problems = [];
      if (screen.parentElement !== container) problems.push('canvas not in its container');
      if (screen.style.display === 'none') problems.push('canvas hidden');
      if (screen.offsetWidth && screen.offsetHeight) {
        const marginBottom = parseFloat(getComputedStyle(screen).marginBottom) || 0;
        const expected = Math.round((screen.offsetHeight + marginBottom) *
          (container.clientWidth / screen.offsetWidth));
        if (Math.abs(container.clientHeight - expected) > 2) {
          problems.push(`container height ${container.clientHeight}px, expected ${expected}px`);
        }
      } else {
        problems.push(`canvas size ${screen.offsetWidth}x${screen.offsetHeight}`);
      }
      if (!problems.length) return;
      console.warn('Emulator canvas problem, repairing:', problems.join('; '));
      this.attachEmulator();
    },
    // On every 'gopher2600-ready' (the first load, a Refresh emulator, a restart after a WASM crash: public/index.html): a new
    // instance starts at a small canvas size, which updateEmulatorScale's retries could miss and leave the pane 0px tall. Attaching
    // and observing again is safe (a no-op when already done).
    handleGopher2600Ready() {
      this.attachEmulator();
      this.applyAdaptiveFrameSkip();
    },
    applyAdaptiveFrameSkip() {
      const enabled = !!this.adaptiveFrameSkipStorage;
      safeWithGopher2600((gopher2600) => {
        if (typeof gopher2600.setAdaptiveFrameSkip === 'function') gopher2600.setAdaptiveFrameSkip(enabled);
      });
    },
    // Measured again whenever the container's width changes (a measurement before the drawer's width settled made the pane too
    // tall), and whenever the canvas changes size (its width and height attributes follow the picture: NTSC, PAL).
    observeEmulatorSize(container, screen) {
      if (this.emulatorResizeObserver || typeof ResizeObserver === 'undefined') {
        return;
      }
      // Only width changes (the callback sets the height, which would report back and loop), measured in an animation frame.
      this.emulatorResizeObserver = new ResizeObserver(() => {
        if (this.emulatorResizePending) return;
        this.emulatorResizePending = true;
        window.requestAnimationFrame(() => {
          this.emulatorResizePending = false;
          const width = container.clientWidth;
          const screenWidth = screen.offsetWidth;
          const screenHeight = screen.offsetHeight;
          if (width === this.lastEmulatorWidth &&
              screenWidth === this.lastScreenWidth &&
              screenHeight === this.lastScreenHeight) {
            return;
          }
          this.lastEmulatorWidth = width;
          this.lastScreenWidth = screenWidth;
          this.lastScreenHeight = screenHeight;
          this.updateEmulatorScale();
        });
      });
      this.emulatorResizeObserver.observe(container);
      this.emulatorResizeObserver.observe(screen);
    },
    // Listener wrapper, so the event object is not taken as a retry count.
    handleWindowResize() {
      this.updateEmulatorScale();
    },
    // Whether the emulator's tool icons are on a line below the refresh button (the pane is too narrow for both on one line),
    // where they are centered instead of at the right.
    updateToolbarWrap() {
      const row = this.$el && this.$el.querySelector && this.$el.querySelector('.emulator-toolbar-row');
      const button = row && row.querySelector('.emulator-refresh-button');
      const icons = row && row.querySelector('.emulator-toolbar-icons');
      if (!button || !icons) return;
      this.emulatorToolbarWrapped = icons.offsetTop >= button.offsetTop + button.offsetHeight;
    },
    updateEmulatorScale(retriesLeft = EMULATOR_MEASURE_RETRIES) {
      this.updateToolbarWrap();
      if (document.fullscreenElement) this.syncFullscreenAspect();
      const container = document.getElementById('gopher2600-target-container');
      const screen = document.getElementById('gopher2600-screen');
      if (!container || !screen) return;
      // No measurement before the canvas has a size (the emulator's first frame) or while the container's width reads 0 (right
      // after a build, before the drawer is laid out again): a 0 scale would leave the pane 0px tall.
      if (!container.clientWidth || !screen.offsetWidth || !screen.offsetHeight) {
        if (retriesLeft > 0) {
          window.setTimeout(
              () => this.updateEmulatorScale(retriesLeft - 1), EMULATOR_MEASURE_INTERVAL);
        }
        return;
      }
      const marginBottom = parseFloat(getComputedStyle(screen).marginBottom) || 0;
      this.emulatorScale = container.clientWidth / screen.offsetWidth;
      this.emulatorHeight =
        Math.round((screen.offsetHeight + marginBottom) * this.emulatorScale);
    },
    startResize() {
      this.resizing = true;
      window.addEventListener('mousemove', this.doResize);
      window.addEventListener('mouseup', this.stopResize);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ew-resize';
    },
    doResize(event) {
      const maxWidth = Math.min(EMULATOR_MAX_WIDTH, window.innerWidth - EDITOR_MIN_WIDTH);
      const width = window.innerWidth - event.clientX;
      this.emulatorWidth = Math.round(
          Math.min(maxWidth, Math.max(EMULATOR_MIN_WIDTH, width)));
    },
    stopResize() {
      if (!this.resizing) return;
      this.resizing = false;
      window.removeEventListener('mousemove', this.doResize);
      window.removeEventListener('mouseup', this.stopResize);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      localStorage.setItem(EMULATOR_WIDTH_KEY, String(this.emulatorWidth));
      // Nudge layout-sensitive widgets (the Blockly canvas sizes its SVG from
      // its container, and only reflows on a window resize). This has to wait
      // for the drawer's new width to be applied to the DOM, otherwise they
      // measure the previous layout.
      this.$nextTick(() => window.dispatchEvent(new Event('resize')));
    },
    startResizeSidebar() {
      this.resizingSidebar = true;
      window.addEventListener('mousemove', this.doResizeSidebar);
      window.addEventListener('mouseup', this.stopResizeSidebar);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ew-resize';
    },
    doResizeSidebar(event) {
      // Only two sizes: wide (names beside the icons) or narrow (names under them), by which side of the middle the
      // pointer is on.
      this.sidebarWidth = event.clientX < SIDEBAR_STACKED_WIDTH ? SIDEBAR_MIN_WIDTH : SIDEBAR_MAX_WIDTH;
    },
    stopResizeSidebar() {
      if (!this.resizingSidebar) return;
      this.resizingSidebar = false;
      window.removeEventListener('mousemove', this.doResizeSidebar);
      window.removeEventListener('mouseup', this.stopResizeSidebar);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(this.sidebarWidth));
      // The editors size themselves from their container, which only changes once the drawer's width is applied.
      this.$nextTick(() => window.dispatchEvent(new Event('resize')));
    },
    startResizeError() {
      this.resizingError = true;
      window.addEventListener('mousemove', this.doResizeError);
      window.addEventListener('mouseup', this.stopResizeError);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ns-resize';
    },
    doResizeError(event) {
      const maxHeight = Math.max(
          ERROR_MIN_HEIGHT, window.innerHeight - ERROR_MIN_REMAINING_HEIGHT);
      const height = window.innerHeight - event.clientY;
      this.errorHeight = Math.round(
          Math.min(maxHeight, Math.max(ERROR_MIN_HEIGHT, height)));
    },
    stopResizeError() {
      if (!this.resizingError) return;
      this.resizingError = false;
      window.removeEventListener('mousemove', this.doResizeError);
      window.removeEventListener('mouseup', this.stopResizeError);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      localStorage.setItem(ERROR_HEIGHT_KEY, String(this.errorHeight));
      // Same reflow nudge as stopResize() above, for the same reason: the
      // Blockly canvas only re-measures its container (which just changed
      // height) on a window resize event, not by itself.
      this.$nextTick(() => window.dispatchEvent(new Event('resize')));
    },
    // buildRom() compiles via WASM asynchronously now (the real bB 1.9
    // toolchain, run through an in-browser WASI shim - see hooks/bb-compiler.js),
    // but the button's progress state still needs a paint before that starts,
    // hence the same setTimeout(...,0) wrapper as when this was synchronous.
    handleRomCancel() {
      cancelBuild();
    },
    handleRomUpdate() {
      if (this.building) return;
      this.building = true;
      window.setTimeout(() => {
        buildRom().finally(() => {
          this.building = false;
          // Attaching and observing again after a build keeps the canvas in place and sized (a no-op when already done).
          this.attachEmulator();
        });
      }, 0);
    },
    // A full reload, if the emulator gets into a state it does not recover from (a WASM crash). The project is in localStorage;
    // the ROM that was showing is loaded again into the new instance (rom-status.js recordLoadedRomForRecovery, emulator.js's
    // 'gopher2600-ready' listener), not built again: a ROM that crashed the emulator would crash it again at once. The Generated tab's
    // code and Save ROM / Test in Stella need an Update ROM again.
    handleRefreshEmulator() {
      markSkipLoadLastProjectCheckOnce();
      window.location.reload();
    },
    // Shows the emulator picture full screen: the canvas's container is what goes full screen
    // (see the #gopher2600-target-container:fullscreen rules), since the browser fixes the size
    // of the full screen element itself and the picture has to keep its aspect ratio.
    handleFullscreen() {
      const container = document.getElementById('gopher2600-target-container');
      if (!container || !container.requestFullscreen) return;
      this.syncFullscreenAspect();
      // (A refusal is told in the console: the browser says why.)
      container.requestFullscreen().catch((error) => console.warn('The emulator could not go full screen:', error && error.message));
    },
    // The picture's width over its height, for the full screen rules to fit it to the display.
    syncFullscreenAspect() {
      const container = document.getElementById('gopher2600-target-container');
      const screen = document.getElementById('gopher2600-screen');
      if (!container || !screen) return;
      const width = parseFloat(screen.style.width) || screen.width;
      const height = parseFloat(screen.style.height) || screen.height;
      if (width && height) container.style.setProperty('--fullscreen-aspect', String(width / height));
    },
    // Saves what the emulator is showing as a PNG.
    handleScreenshot() {
      const shot = captureEmulatorScreenshot();
      if (!shot) {
        this.errorStorage = 'There is no emulator picture to capture yet.';
        return;
      }
      const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
      shot.toBlob((blob) => {
        if (!blob) return;
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `screenshot-${stamp}.png`;
        link.click();
        URL.revokeObjectURL(link.href);
      }, 'image/png');
    },
    // The ROM's file name, without the extension: the Project tab's Title and Version (0.0.0 when none), dots as dashes, as the
    // saved project's name (My_Game_1-0-0); compiled-rom with no Title.
    romBaseName() {
      const config = this.configurationStorage || {};
      const title = config.projectTitle && sanitizeForFilename(config.projectTitle);
      if (!title) return 'compiled-rom';
      const version = sanitizeForFilename(config.projectVersion || '0.0.0').replace(/\./g, '-');
      return `${title}_${version}`;
    },
    handleRestartRom() {
      restartEmulatorRom();
    },
    // The two buttons in the top right corner of the console: empty the log (and the error under it), or save what it shows as a text file.
    handleClearConsoleLog() {
      clearCompileLog();
      this.errorStorage = '';
      this.errorBannerHighlight = '';
    },
    async handleSaveConsoleLog() {
      const wrapper = this.$refs.errorScrollWrapper;
      const text = ((wrapper && wrapper.innerText) || '').trim();
      if (!text) return;
      const blob = new Blob([text + '\n'], {type: 'text/plain'});
      const name = `${this.romBaseName()}-log.txt`;
      if (window.showSaveFilePicker) {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: name,
            types: [{description: 'Text file (.txt)', accept: {'text/plain': ['.txt']}}],
            excludeAcceptAllOption: true,
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          if (!(e && (e.name === 'SecurityError' || e.name === 'NotAllowedError'))) {
            this.errorStorage = `Could not save the log: ${e.message}`;
            return;
          }
        }
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
    },
    handleSaveRomClick() {
      this.romSaveMenuOpen = !this.romSaveMenuOpen;
    },
    // extension: which one to download as when there is no save dialog with a type
    // list (see handleSaveRomClick); ignored when there is one.
    async handleRomDownload(extension = 'bin') {
      if (!this.compiledRomBytes) {
        this.errorStorage =
          'There is no compiled ROM yet; use "Update ROM" first.';
        return;
      }
      const blob = new Blob([this.compiledRomBytes.output], {type: 'application/octet-stream'});
      const fileExtension = ['a26', 'a78'].includes(extension) ? extension : 'bin';
      const FILE_TYPES = {
        bin: {description: 'Atari 2600 ROM (.bin)', accept: {'application/x-atari-2600-rom-bin': ['.bin']}},
        a26: {description: 'Atari 2600 ROM (.a26)', accept: {'application/x-atari-2600-rom-a26': ['.a26']}},
        a78: {description: 'Atari 7800 ROM (.a78)', accept: {'application/x-atari-7800-rom-a78': ['.a78']}},
      };
      if (window.showSaveFilePicker) {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: `${this.romBaseName()}.${fileExtension}`,
            // Each type has its own made-up MIME type. A shared one is merged into a
            // single entry, and a real one such as application/octet-stream is
            // expanded by the browser into every extension it knows for it (the
            // dialog then showed .bin on its own, or both extensions on each entry).
            types: [FILE_TYPES[fileExtension]],
            excludeAcceptAllOption: true,
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          return;
        } catch (e) {
          // Cancelling the dialog is not an error.
          if (e && e.name === 'AbortError') return;
          // A page inside a frame of another site (the online version embedded in one) is not allowed the file picker (a SecurityError,
          // or a NotAllowedError when the handle cannot be written to): it downloads the file like a browser without the picker does.
          if (!(e && (e.name === 'SecurityError' || e.name === 'NotAllowedError'))) {
            this.errorStorage = `Could not save the ROM: ${e.message}`;
            return;
          }
        }
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${this.romBaseName()}.${fileExtension}`;
      link.click();
    },
    // Opens the ROM in the user's Stella (its path on the Options tab), with no extra options. Desktop build only (isElectron).
    async handleTestInStella() {
      if (!this.compiledRomBytes) {
        this.errorStorage = 'There is no compiled ROM yet; use "Update ROM" first.';
        return;
      }
      if (!this.stellaPathStorage) {
        this.errorStorage = 'Set the Stella installation location on the Options tab first.';
        return;
      }
      this.launchingStella = true;
      try {
        const result = await window.electronAPI.launchStella(this.stellaPathStorage, this.compiledRomBytes.output);
        if (!result.success) {
          // escapeHtml - errorStorage's <pre> renders via v-html now (see
          // showError's boldenErrorHeaders), so a raw '<'/'>'/'&' in a
          // Stella launch error would otherwise be parsed as real markup.
          this.errorStorage = `Couldn't launch Stella: ${escapeHtml(result.error)}`;
        }
      } finally {
        this.launchingStella = false;
      }
    },
    // Front-panel switches - Gopher2600 (unlike Javatari) draws no
    // console-panel graphic itself, so these are real UI, wired
    // directly to gopher2600-wasm's exposed API (tools/gopher2600-wasm/main.go).
    handleTogglePower(poweredOn) {
      this.emulatorPoweredOn = poweredOn;
      safeWithGopher2600((gopher2600) => {
        if (poweredOn) {
          gopher2600.powerOn();
          // A fresh VCS resets every switch to hardware defaults - restore
          // whatever position the UI currently shows for the persistent
          // (non-momentary) ones.
          gopher2600.setColorMode(this.emulatorColorMode);
          gopher2600.setDifficulty('left', this.emulatorLeftDifficultyPro);
          gopher2600.setDifficulty('right', this.emulatorRightDifficultyPro);
        } else {
          gopher2600.powerOff();
        }
      });
    },
    handlePressReset() {
      safeWithGopher2600((gopher2600) => gopher2600.pressReset());
    },
    handleReleaseReset() {
      safeWithGopher2600((gopher2600) => gopher2600.releaseReset());
    },
    handlePressSelect() {
      safeWithGopher2600((gopher2600) => gopher2600.pressSelect());
    },
    handleReleaseSelect() {
      safeWithGopher2600((gopher2600) => gopher2600.releaseSelect());
    },
    // The 7800 console's Pause button (see the panel's Pause button; the 2600 emulators have no such call and ignore it).
    handlePressPause() {
      safeWithGopher2600((gopher2600) => gopher2600.pressPause());
    },
    handleReleasePause() {
      safeWithGopher2600((gopher2600) => gopher2600.releasePause());
    },
    handleToggleColorMode(color) {
      this.emulatorColorMode = color;
      safeWithGopher2600((gopher2600) => gopher2600.setColorMode(color));
    },
    handleToggleDifficulty(port, pro) {
      if (port === 'left') this.emulatorLeftDifficultyPro = pro;
      else this.emulatorRightDifficultyPro = pro;
      safeWithGopher2600((gopher2600) => gopher2600.setDifficulty(port, pro));
    },
  },
};
</script>
<!-- The app-wide style (the rules other files call App.vue's), unscoped, in this order: styles/app-surfaces.css, app-layout.css,
     app-controls.css, app-dark-mode.css, app-sidebar.css. Unscoped also because #gopher2600-screen is in public/index.html, moved into
     this component by attachEmulator(), so it never has this component's scope attribute. Then this component's scoped style,
     styles/app-shell.css. -->
<style src="./styles/app-surfaces.css"></style>
<style src="./styles/app-layout.css"></style>
<style src="./styles/app-controls.css"></style>
<style src="./styles/app-dark-mode.css"></style>
<style src="./styles/app-sidebar.css"></style>
<style scoped src="./styles/app-shell.css"></style>
