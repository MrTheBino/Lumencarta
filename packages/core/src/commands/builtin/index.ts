import type { CommandDefinition } from '../types';
import { placeAsset, removeElement, restoreElement } from './elements';
import { moveElements, moveRoom, moveWall } from './moves';
import { patchLayerElements, patchManyLayers } from './patch';
import { setShadowStyle, updateAssets } from './objects';
import { scatterAssets } from './scatter';
import { addLight, setLighting, updateLights } from './lights';
import { generateCave, generateRooms } from './generators';
import { applyStyle, restoreStyle } from './presets';
import { addPattern, erasePattern, setPatternStyle } from './patterns';
import { replaceAsset, setPortalStyle, setRoomStyle, setWallStyle, setWaterStyle } from './styles';
import { placeDoor, placeWindow, setPortalState } from './portals';
import { addRoom, drawWall, extendWall, subtractRoom } from './rooms';
import { fillTerrain, paintTerrain, setTerrainSlot } from './terrain';
import { drawPath, updatePath } from './paths';
import { addWater, subtractWater } from './water';
import { addFloor, moveFloor, removeFloor, renameFloor, restoreFloor, setTracing } from './floors';
import {
  addLayer,
  moveLayer,
  removeLayer,
  renameLayer,
  restoreLayer,
  setLayerLocked,
  setLayerVisible,
} from './layers';
import { setMapPacks, setMapProperties } from './map';
import {
  addConnection,
  addOpening,
  cutOpening,
  setStoryHeight,
  updateConnection,
} from './floor-features';
import { restoreLook, setLook } from './look';
import { restoreSun, setSun } from './sun';
import { addRoof, moveRoof, updateRoof } from './roofs';
import { addText, updateText } from './texts';
import { fillMood, paintMood, updateMood } from './mood';

/** All built-in commands. They register through the extension registry like plugins (rule 7). */
export const BUILTIN_COMMANDS: readonly CommandDefinition[] = [
  setMapProperties,
  setMapPacks,
  setStoryHeight,
  setLook,
  restoreLook,
  paintMood,
  fillMood,
  updateMood,
  addConnection,
  updateConnection,
  addOpening,
  cutOpening,
  addFloor,
  removeFloor,
  restoreFloor,
  renameFloor,
  moveFloor,
  setTracing,
  addLayer,
  removeLayer,
  restoreLayer,
  renameLayer,
  moveLayer,
  setLayerVisible,
  setLayerLocked,
  placeAsset,
  removeElement,
  restoreElement,
  patchLayerElements,
  patchManyLayers,
  updateAssets,
  setShadowStyle,
  scatterAssets,
  addPattern,
  erasePattern,
  setPatternStyle,
  setRoomStyle,
  setWallStyle,
  setPortalStyle,
  setWaterStyle,
  replaceAsset,
  addRoom,
  subtractRoom,
  drawWall,
  extendWall,
  placeDoor,
  placeWindow,
  paintTerrain,
  fillTerrain,
  setTerrainSlot,
  drawPath,
  updatePath,
  addWater,
  subtractWater,
  setPortalState,
  moveRoom,
  moveWall,
  moveElements,
  addLight,
  updateLights,
  setLighting,
  setSun,
  restoreSun,
  addRoof,
  updateRoof,
  moveRoof,
  addText,
  updateText,
  generateCave,
  generateRooms,
  applyStyle,
  restoreStyle,
];
