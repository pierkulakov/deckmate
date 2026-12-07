import { sanitizeBoardScene } from '../src/board-scene-safety.ts';

export type VisionSceneInput = {
  elements: readonly Record<string, unknown>[];
  appState: Record<string, unknown>;
  files: Record<string, unknown>;
};

// 2026-11-10: sanitize only at trust boundaries, not on pointer events; image serialization remains deferred.
export function sanitizeVisionScene(input: VisionSceneInput) {
  return sanitizeBoardScene({ type: 'excalidraw', version: 2, ...input });
}

const unversionedElements = new WeakMap<object, number>();
let nextElementIdentity = 0;

function elementVersion(element: Record<string, unknown>): unknown {
  if (element.version !== undefined) return element.version;
  // 2026-11-10: unversioned imports still need distinct identities before Excalidraw restores their revision fields.
  if (!unversionedElements.has(element)) unversionedElements.set(element, ++nextElementIdentity);
  return unversionedElements.get(element);
}

function revisionOf({ elements, appState, files }: VisionSceneInput) {
  return {
    elements: elements.map(element => [element.id, elementVersion(element), element.versionNonce] as const),
    files: Object.keys(files).sort(),
    background: appState.viewBackgroundColor,
    gridSize: appState.gridSize,
    gridStep: appState.gridStep,
    gridModeEnabled: appState.gridModeEnabled,
  };
}

export function visionSceneSignature(input: VisionSceneInput): string {
  return JSON.stringify(revisionOf(input));
}

// 2026-11-26: selection and viewport changes can reuse the scene; compare revision fields without allocating
// a string per element. Canvas updates can mutate an element in place, so object identity alone isn't a revision.
function unchanged(previous: ReturnType<typeof revisionOf>, { elements, appState, files }: VisionSceneInput) {
  return previous.elements.length === elements.length && previous.background === appState.viewBackgroundColor
    && previous.gridSize === appState.gridSize && previous.gridStep === appState.gridStep && previous.gridModeEnabled === appState.gridModeEnabled
    && previous.files.length === Object.keys(files).length && previous.files.every(id => Object.hasOwn(files, id))
    && elements.every((el, i) => { const [id, version, nonce] = previous.elements[i]; return el.id === id && elementVersion(el) === version && el.versionNonce === nonce; });
}

export function deferredVisionScene(serialize: (input: VisionSceneInput) => void) {
  let revision: ReturnType<typeof revisionOf> | undefined;
  let signature: string | undefined;
  let inGesture = false;
  let pending: VisionSceneInput | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    pending = null;
  }

  function flush() {
    const input = pending;
    cancel();
    if (input) {
      if (inGesture) { revision = revisionOf(input); signature = undefined; }
      inGesture = false;
      serialize(input);
    }
  }

  return {
    flush,
    reset(input: VisionSceneInput) { cancel(); inGesture = false; revision = revisionOf(input); signature = undefined; },
    update(input: VisionSceneInput): boolean {
      const gesture = Boolean(input.appState.selectedElementsAreBeingDragged || input.appState.isResizing || input.appState.isRotating || input.appState.newElement);
      // The first changed revision locks navigation. Later moves need only retain the latest input for Save or release.
      if (inGesture && gesture) { pending = input; return false; }
      const changed = !revision || !unchanged(revision, input);
      if (changed) { revision = revisionOf(input); signature = undefined; }
      if (changed || pending) {
        pending = input;
        if (gesture) { clearTimeout(timer); timer = undefined; }
        // 2026-11-26: hovering after release updates the pending viewport, but must not perpetually
        // postpone serializing the gesture's final edit.
        else if (changed || timer === undefined) { clearTimeout(timer); timer = setTimeout(flush, 32); }
      }
      inGesture = gesture && changed;
      return changed;
    },
    get inGesture() { return inGesture; },
    get signature() { return signature ??= revision ? JSON.stringify(revision) : ''; },
  };
}
