// More MCP servers, knowledge vaults imported from real public sources, and curated resources.
import type { McpEntry, VaultTpl, Resource } from './catalog';

const npx = (...a: string[]) => ({ type: 'local', command: ['cmd', '/c', 'npx', '-y', ...a], enabled: true });
const uvx = (...a: string[]) => ({ type: 'local', command: ['cmd', '/c', 'uvx', ...a], enabled: true });
const remote = (url: string) => ({ type: 'remote', url, enabled: true });

export const MORE_MCPS: McpEntry[] = [
  { id: 'westcode', name: 'WestCode Knowledge', note: 'Built in. Lets agents search your skills, vault notes, curated resources and project code, and summarize a project, reading only what they need.', icon: 'westcode', entry: { type: 'local', enabled: true }, resolve: 'self' },
  { id: 'filesystem', name: 'Filesystem', note: 'Read and write files in your user folder only (official reference server).', icon: 'modelcontextprotocol.io', entry: npx('@modelcontextprotocol/server-filesystem', '%USERPROFILE%') },
  { id: 'desktop-commander', name: 'Desktop Commander', note: 'Terminal commands, processes and file edits on this PC. Powerful: review what it runs.', icon: 'desktopcommander.app', entry: npx('@wonderwhy-er/desktop-commander') },
  { id: 'godot', name: 'Godot', note: 'Launch the Godot editor, run projects, read debug output. Needs Godot installed.', icon: 'godotengine.org', entry: npx('@coding-solo/godot-mcp') },
  { id: 'docker', name: 'Docker', note: 'Docker MCP Toolkit gateway: containers plus the Docker MCP catalog. Needs Docker Desktop with MCP Toolkit on.', icon: 'docker.com', entry: { type: 'local', command: ['docker', 'mcp', 'gateway', 'run'], enabled: true } },
  { id: 'gitlab', name: 'GitLab', note: 'Issues, merge requests and pipelines. Signs in with GitLab.', icon: 'gitlab.com', entry: remote('https://gitlab.com/api/v4/mcp') },
  { id: 'firebase', name: 'Firebase', note: 'Projects, Firestore, Auth and hosting through the Firebase CLI (signs in with Google).', icon: 'firebase.google.com', entry: npx('firebase-tools@latest', 'mcp') },
  { id: 'postgres', name: 'PostgreSQL', note: 'Read-only SQL on a Postgres database. Set the DATABASE_URL environment variable first.', icon: 'postgresql.org', entry: npx('@modelcontextprotocol/server-postgres', '%DATABASE_URL%') },
  { id: 'sqlite', name: 'SQLite', note: 'Query and edit a local SQLite file (westcode.db in your user folder).', icon: 'sqlite.org', entry: uvx('mcp-server-sqlite', '--db-path', '%USERPROFILE%\\westcode.db') },
  { id: 'mongodb', name: 'MongoDB', note: 'Query collections and Atlas. Set MDB_MCP_CONNECTION_STRING first.', icon: 'mongodb.com', entry: npx('mongodb-mcp-server', '--readOnly') },
  { id: 'cloudflare-observability', name: 'Cloudflare logs', note: 'Worker logs and analytics. Signs in with Cloudflare.', icon: 'cloudflare.com', entry: remote('https://observability.mcp.cloudflare.com/mcp') },
  { id: 'elevenlabs', name: 'ElevenLabs audio', note: 'Generate speech, sound effects and music. Set ELEVENLABS_API_KEY first.', icon: 'elevenlabs.io', entry: uvx('elevenlabs-mcp') },
  { id: 'motion', name: 'Motion', note: 'Create and edit motion graphics and video ads with Motion. Signs in with your Motion account.', icon: 'motion.so', entry: remote('https://mcp.motion.so/mcp') },
  { id: 'serena', name: 'Serena code search', note: 'Semantic code navigation (symbols, references) using language servers. Needs uv and git.', icon: 'github.com', entry: uvx('--from', 'git+https://github.com/oraios/serena', 'serena', 'start-mcp-server') },
];

const v = (id: string, name: string, icon: string, note: string, repo: string, branch: string, sub: string, license: string): VaultTpl =>
  ({ id, name, icon, note: `${note} Imported from github.com/${repo}.`, files: [], src: { repo, branch, sub, license } });
export const SOURCE_VAULTS: VaultTpl[] = [
  v('src-roblox-docs', 'Roblox Creator Docs', 'Box', 'The official Roblox creator documentation as notes.', 'Roblox/creator-docs', 'main', 'content/en-us', 'CC BY 4.0'),
  v('src-system-design', 'System Design Primer', 'Layers', 'Scalability, caching, databases and interview-grade system design.', 'donnemartin/system-design-primer', 'master', '', 'CC BY 4.0'),
  v('src-bytebytego', 'System Design 101', 'Network', 'Visual explanations of systems and protocols.', 'ByteByteGoHq/system-design-101', 'main', '', 'CC BY-NC-ND 4.0'),
  v('src-owasp', 'OWASP Cheat Sheets', 'ShieldCheck', 'Secure development cheat sheets for every topic.', 'OWASP/CheatSheetSeries', 'master', 'cheatsheets', 'CC BY-SA 4.0'),
  v('src-rust-book', 'The Rust Book', 'FileCode', 'The Rust Programming Language book.', 'rust-lang/book', 'main', 'src', 'MIT / Apache-2.0'),
  v('src-tldr', 'tldr command cheat sheets', 'Terminal', 'Short practical examples for thousands of CLI tools.', 'tldr-pages/tldr', 'main', 'pages', 'CC BY 4.0'),
  v('src-node-bp', 'Node.js Best Practices', 'Code', 'Architecture, errors, testing, security and production practices for Node.', 'goldbergyoni/nodebestpractices', 'master', 'sections', 'CC BY-SA 4.0'),
  v('src-clean-js', 'Clean Code JavaScript', 'Sparkles', 'Clean Code principles adapted to JavaScript.', 'ryanmcdermott/clean-code-javascript', 'master', '', 'MIT'),
  v('src-frontend-checklist', 'Front-End Checklist', 'ListChecks', 'Checklist for shipping production websites.', 'thedaviddias/Front-End-Checklist', 'master', '', 'CC0'),
  v('src-secret-knowledge', 'Book of Secret Knowledge', 'Telescope', 'Curated sysadmin, network and security tools and manuals.', 'trimstray/the-book-of-secret-knowledge', 'master', '', 'MIT'),
  v('src-kepano', 'Kepano vault template', 'Brain', 'A complete, opinionated Obsidian vault structure from Obsidian\'s CEO.', 'kepano/kepano-obsidian', 'main', '', 'MIT'),
  v('src-obsidian-help', 'Obsidian Help', 'BookText', 'The official Obsidian manual as a vault.', 'obsidianmd/obsidian-help', 'master', 'en', 'MIT'),
];

const r = (id: string, name: string, kind: string, icon: string, url: string, license: string, note: string, how: string): Resource => ({ id, name, kind, icon, url, license, note, how });
export const MORE_RESOURCES: Resource[] = [
  // docs
  r('mdn', 'MDN Web Docs', 'Docs', 'developer.mozilla.org', 'https://developer.mozilla.org', 'CC BY-SA 2.5', 'The reference for HTML, CSS, JS and Web APIs.', 'Search "mdn <api>"; check browser compatibility tables.'),
  r('roblox-docs', 'Roblox Creator Docs', 'Docs', 'create.roblox.com', 'https://create.roblox.com/docs', 'CC BY 4.0', 'Engine API reference and guides.', 'Also importable as a vault.'),
  r('unreal-docs', 'Unreal Engine docs', 'Docs', 'dev.epicgames.com', 'https://dev.epicgames.com/documentation/en-us/unreal-engine', 'Epic', 'Official UE5 documentation.', 'Pair with the unreal-engine skill.'),
  r('unity-docs', 'Unity Manual', 'Docs', 'docs.unity3d.com', 'https://docs.unity3d.com/Manual/index.html', 'Unity', 'Official Unity manual and scripting API.', 'Pick your Unity version in the top bar.'),
  r('godot-docs', 'Godot docs', 'Docs', 'docs.godotengine.org', 'https://docs.godotengine.org/en/stable/', 'CC BY 3.0', 'Official Godot 4 documentation.', ''),
  r('blender-manual', 'Blender Manual', 'Docs', 'docs.blender.org', 'https://docs.blender.org/manual/en/latest/', 'CC BY-SA 4.0', 'Every Blender tool explained.', 'Python API: docs.blender.org/api/current'),
  r('threejs-docs', 'three.js docs & examples', 'Docs', 'threejs.org', 'https://threejs.org/examples/', 'MIT', 'Hundreds of runnable WebGL/WebGPU examples.', 'View source on any example.'),
  r('webdev', 'web.dev', 'Docs', 'web.dev', 'https://web.dev/learn', 'CC BY 4.0', 'Google courses on CSS, performance, accessibility.', ''),
  r('wai-aria', 'ARIA Authoring Practices', 'Docs', 'w3.org', 'https://www.w3.org/WAI/ARIA/apg/patterns/', 'W3C', 'Accessible patterns for menus, dialogs, tabs and more.', 'Copy the keyboard model per pattern.'),
  r('mcp-spec', 'Model Context Protocol', 'Docs', 'modelcontextprotocol.io', 'https://modelcontextprotocol.io', 'MIT', 'MCP spec, SDKs and server examples.', ''),
  // engines and frameworks
  r('godot', 'Godot Engine', 'Game frameworks', 'godotengine.org', 'https://godotengine.org', 'MIT', 'Free open-source 2D/3D engine.', ''),
  r('bevy', 'Bevy', 'Game frameworks', 'bevyengine.org', 'https://bevyengine.org', 'MIT / Apache-2.0', 'Data-driven ECS game engine in Rust.', 'cargo add bevy'),
  r('phaser', 'Phaser', 'Game frameworks', 'phaser.io', 'https://phaser.io', 'MIT', '2D HTML5 game framework.', 'npm i phaser'),
  r('pixijs', 'PixiJS', 'Game frameworks', 'pixijs.com', 'https://pixijs.com', 'MIT', 'Fast 2D WebGL/WebGPU renderer.', 'npm i pixi.js'),
  r('babylon', 'Babylon.js', 'Game frameworks', 'babylonjs.com', 'https://www.babylonjs.com', 'Apache-2.0', 'Full 3D web engine with an editor and playground.', 'npm i @babylonjs/core'),
  r('rapier', 'Rapier physics', 'Game frameworks', 'rapier.rs', 'https://rapier.rs', 'Apache-2.0', '2D/3D physics for Rust and JS (WASM).', 'npm i @dimforge/rapier3d-compat'),
  r('r3f', 'React Three Fiber + drei', 'Game frameworks', 'pmnd.rs', 'https://r3f.docs.pmnd.rs', 'MIT', 'React renderer for three.js with helpers.', 'npm i three @react-three/fiber @react-three/drei'),
  // UI
  r('radix', 'Radix Primitives', 'UI kits', 'radix-ui.com', 'https://www.radix-ui.com/primitives', 'MIT', 'Unstyled accessible components.', 'npm i radix-ui'),
  r('headlessui', 'Headless UI', 'UI kits', 'headlessui.com', 'https://headlessui.com', 'MIT', 'Accessible unstyled components for React and Vue.', ''),
  r('react-aria', 'React Aria', 'UI kits', 'react-spectrum.adobe.com', 'https://react-spectrum.adobe.com/react-aria/', 'Apache-2.0', 'Adobe\'s accessibility-first hooks and components.', ''),
  r('aceternity', 'Aceternity UI', 'UI kits', 'ui.aceternity.com', 'https://ui.aceternity.com', 'MIT (free components)', 'Animated Tailwind + Motion components.', 'Copy components; restyle to your brand.'),
  r('tailwind', 'Tailwind CSS', 'UI kits', 'tailwindcss.com', 'https://tailwindcss.com', 'MIT', 'Utility-first CSS framework.', 'npm i tailwindcss @tailwindcss/vite'),
  // design refs
  r('mobbin', 'Mobbin', 'Design refs', 'mobbin.com', 'https://mobbin.com', 'Reference only', 'Real app screens and flows to study.', 'Study patterns; never copy branding.'),
  r('godly', 'Godly', 'Design refs', 'godly.website', 'https://godly.website', 'Reference only', 'Curated outstanding web design.', ''),
  r('awwwards', 'Awwwards', 'Design refs', 'awwwards.com', 'https://www.awwwards.com', 'Reference only', 'Award-winning sites and techniques.', ''),
  r('refactoring-ui', 'Laws of UX', 'Design refs', 'lawsofux.com', 'https://lawsofux.com', 'Reference only', 'Psychology principles behind good interfaces.', ''),
  // color and type
  r('oklch', 'OKLCH Color Picker', 'Color', 'oklch.com', 'https://oklch.com', 'Free tool', 'Perceptual colour picker for CSS.', ''),
  r('radix-colors', 'Radix Colors', 'Color', 'radix-ui.com', 'https://www.radix-ui.com/colors', 'MIT', 'Accessible 12-step scales, light and dark.', 'npm i @radix-ui/colors'),
  r('coolors', 'Coolors', 'Color', 'coolors.co', 'https://coolors.co', 'Free tool', 'Palette generator.', ''),
  r('typescale', 'Type Scale', 'Fonts', 'typescale.com', 'https://typescale.com', 'Free tool', 'Preview modular type scales.', ''),
  r('fontsource', 'Fontsource', 'Fonts', 'fontsource.org', 'https://fontsource.org', 'Per font (mostly OFL)', 'Self-host open-source fonts via npm.', 'npm i @fontsource-variable/inter'),
  // animation
  r('motion', 'Motion', 'Animation', 'motion.dev', 'https://motion.dev', 'MIT', 'Animation library for JS and React (formerly Framer Motion).', 'npm i motion'),
  r('gsap', 'GSAP', 'Animation', 'gsap.com', 'https://gsap.com', 'Free (GSAP standard licence)', 'Timelines, ScrollTrigger, SplitText.', 'npm i gsap'),
  r('lenis', 'Lenis', 'Animation', 'lenis.darkroom.engineering', 'https://lenis.darkroom.engineering', 'MIT', 'Smooth scrolling that keeps native scroll.', 'npm i lenis'),
  r('rive', 'Rive', 'Animation', 'rive.app', 'https://rive.app', 'Free tier', 'Interactive vector animations with state machines.', ''),
  r('easings', 'Easing functions', 'Animation', 'easings.net', 'https://easings.net', 'Reference', 'Cheat sheet of easing curves.', ''),
  // VFX / shaders / textures
  r('shadertoy', 'Shadertoy', 'Shaders', 'shadertoy.com', 'https://www.shadertoy.com', 'Per shader (often CC BY-NC-SA)', 'Thousands of GLSL shaders to learn from.', 'Check each shader\'s licence before reuse.'),
  r('book-of-shaders', 'The Book of Shaders', 'Shaders', 'thebookofshaders.com', 'https://thebookofshaders.com', 'Reference', 'Step-by-step fragment shader guide.', ''),
  r('iquilez', 'Inigo Quilez articles', 'Shaders', 'iquilezles.org', 'https://iquilezles.org/articles/', 'Reference (code MIT)', 'SDFs, noise and raymarching techniques.', ''),
  r('kenney-particles', 'Kenney Particle Pack', 'VFX', 'kenney.nl', 'https://kenney.nl/assets/particle-pack', 'CC0', '80 particle textures for VFX.', 'Download; import as particle textures.'),
  r('textures-com', 'Textures.com (free tier)', 'Textures', 'textures.com', 'https://www.textures.com', 'Custom licence', 'Photo textures with a daily free allowance.', 'Read the licence for game use.'),
  r('polyhaven-hdri', 'Poly Haven HDRIs', 'Textures', 'polyhaven.com', 'https://polyhaven.com/hdris', 'CC0', 'HDRI skies for lighting and reflections.', ''),
  // 3D / Blender
  r('blenderkit', 'BlenderKit', '3D models', 'blenderkit.com', 'https://www.blenderkit.com', 'Royalty-free / CC0 (per asset)', 'Models, materials and HDRIs inside Blender.', 'Install the add-on from its site.'),
  r('smithsonian', 'Smithsonian 3D', '3D models', 'smithsonian.edu', 'https://3d.si.edu', 'CC0 (marked items)', 'Museum scans; many CC0.', ''),
  // perf and tools
  r('pagespeed', 'PageSpeed Insights', 'Performance', 'pagespeed.web.dev', 'https://pagespeed.web.dev', 'Free tool', 'Lighthouse + real-user Core Web Vitals.', ''),
  r('bundlephobia', 'Bundlephobia', 'Performance', 'bundlephobia.com', 'https://bundlephobia.com', 'Free tool', 'Cost of npm packages before you add them.', ''),
  r('squoosh', 'Squoosh', 'Tools', 'squoosh.app', 'https://squoosh.app', 'Apache-2.0', 'Compress images to AVIF/WebP in the browser.', ''),
  r('svgomg', 'SVGOMG', 'Tools', 'jakearchibald.github.io', 'https://jakearchibald.github.io/svgomg/', 'MIT', 'Optimize SVGs.', ''),
  r('regex101', 'regex101', 'Tools', 'regex101.com', 'https://regex101.com', 'Free tool', 'Build and debug regular expressions.', ''),
  r('excalidraw', 'Excalidraw', 'Tools', 'excalidraw.com', 'https://excalidraw.com', 'MIT', 'Hand-drawn diagrams.', ''),
  r('mermaid', 'Mermaid', 'Tools', 'mermaid.js.org', 'https://mermaid.js.org', 'MIT', 'Diagrams from text (renders in Obsidian and GitHub).', ''),
  // tutorials, papers
  r('learnopengl', 'LearnOpenGL', 'Tutorials', 'learnopengl.com', 'https://learnopengl.com', 'CC BY-NC 4.0', 'Graphics programming from triangles to PBR.', ''),
  r('gameprogpatterns', 'Game Programming Patterns', 'Tutorials', 'gameprogrammingpatterns.com', 'https://gameprogrammingpatterns.com', 'Free to read', 'Patterns for game architecture.', ''),
  r('redblob', 'Red Blob Games', 'Tutorials', 'redblobgames.com', 'https://www.redblobgames.com', 'Free to read', 'Interactive guides to pathfinding, hex grids, noise.', ''),
  r('gpu-gems', 'GPU Gems (free)', 'Papers', 'developer.nvidia.com', 'https://developer.nvidia.com/gpugems/gpugems/contributors', 'Free to read', 'Classic real-time rendering techniques.', ''),
  r('arxiv-cs', 'arXiv (CS)', 'Papers', 'arxiv.org', 'https://arxiv.org/list/cs/recent', 'Per paper', 'Latest computer science papers.', ''),
  r('roadmap', 'roadmap.sh', 'Tutorials', 'roadmap.sh', 'https://roadmap.sh', 'Free', 'Learning roadmaps for every developer role.', ''),
  // repos
  r('awesome', 'Awesome lists', 'Repos', 'github.com', 'https://github.com/sindresorhus/awesome', 'CC0', 'Curated lists for every topic.', ''),
  r('awesome-mcp', 'Awesome MCP servers', 'Repos', 'github.com', 'https://github.com/punkpeye/awesome-mcp-servers', 'MIT', 'Directory of community MCP servers.', 'Add one in Library > MCP > custom.'),
  r('awesome-gamedev', 'Awesome game development', 'Repos', 'github.com', 'https://github.com/ellisonleao/magictools', 'CC BY 4.0', 'Game dev tools, assets and engines.', ''),
];
