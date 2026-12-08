// Configuración de Metro: añade .wasm como recurso para que expo-sqlite funcione en la web.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('wasm');

module.exports = config;
