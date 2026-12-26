//! Liaison WebAssembly sans outil externe : des octets JSON entrent, des octets JSON sortent.
//! L'autre moitié est dans `packages/bridge/src/wasm.ts`.

#[unsafe(no_mangle)]
pub extern "C" fn rk_alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()).cast()
}

/// # Safety
/// `ptr` et `len` doivent venir d'un même `rk_alloc` ou `rk_call`, et n'être libérés qu'une fois.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn rk_free(ptr: *mut u8, len: usize) {
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}

/// Renvoie l'adresse (32 bits hauts) et la longueur (32 bits bas) de la réponse, à libérer avec `rk_free`.
///
/// # Safety
/// `ptr` doit désigner `len` octets lisibles obtenus avec `rk_alloc`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn rk_call(ptr: *const u8, len: usize) -> u64 {
    let request = String::from_utf8_lossy(unsafe { std::slice::from_raw_parts(ptr, len) });
    let response = rumikube_api::call(&request).into_bytes().into_boxed_slice();
    let len = response.len() as u64;
    let ptr = Box::into_raw(response).cast::<u8>() as usize as u64;
    (ptr << 32) | len
}
