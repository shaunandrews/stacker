import { World } from '@iwsdk/core';
import projectOptions from 'virtual:iwsdk-project';
import { diag, installDiag } from './diag.js';
import { initSplash } from './splash.js';
import { StackerSystem } from './stacker-system.js';

installDiag();

World.create(
  document.getElementById('scene-container') as HTMLDivElement,
  projectOptions,
).then((world) => {
  initSplash(world);
  world.registerSystem(StackerSystem);
}).catch((e) => diag('create-failed', { m: String(e) }));
