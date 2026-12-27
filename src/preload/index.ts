import { contextBridge } from 'electron'

// Seule passerelle entre l'interface et le système. Les sauvegardes viendront ici.
contextBridge.exposeInMainWorld('biosphere', { platform: process.platform })
