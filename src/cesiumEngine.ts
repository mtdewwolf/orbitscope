import init from 'cesium-rs'
import wasmUrl from 'cesium-rs/cesium_rs_bg.wasm?url'
import { wrapEngine, type CesiumEngine } from './cesiumMath.ts'

export * from './cesiumMath.ts'

let enginePromise: Promise<CesiumEngine> | undefined

export function loadCesiumEngine(): Promise<CesiumEngine> {
  return (enginePromise ??= init({ module_or_path: wasmUrl }).then(wrapEngine))
}
