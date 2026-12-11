// PixiJS compiles shaders with eval() by default; our CSP forbids eval. This module installs
// eval-free code paths (https://pixijs.com/8.x/guides/advanced/csp). Must load before PixiJS runs.
import 'pixi.js/unsafe-eval';
import { mount } from 'svelte';
import './fonts/fonts.css';
import App from './App.svelte';
import { installErrorForwarding } from './host';

installErrorForwarding();

const target = document.getElementById('app');
if (!target) throw new Error('Lumencarta: #app element missing in index.html');

export default mount(App, { target });
