// Deliberate violation: plugins-only-plugin-api (the plugin-api import is allowed)
import { api } from '../../packages/plugin-api/src/index';
import { render } from '../../packages/render/src/index';
export const p = [api, render];
