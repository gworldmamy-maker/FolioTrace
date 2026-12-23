import {defineConfig} from 'vite'
import {svelte} from '@sveltejs/vite-plugin-svelte'
export default defineConfig({base:'./',plugins:[svelte({onwarn:(w,show)=>{if(!w.code.startsWith('a11y_')&&!w.code.endsWith('_deprecated'))show(w)}})],build:{target:'chrome140'}})
