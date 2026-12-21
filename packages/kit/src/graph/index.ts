export type Step = { name: string; timeScale: number }
export type Graph = {
	version: number
	stages: Record<string, Step[]>
	chain: string[]
	settings: Record<string, unknown>
	degrade: string[]
	stepNames: string[]
	setEnabled(name: string, enabled: boolean): void
	isEnabled(name: string): boolean
	toJSON(): Record<string, unknown>
}

type Obj = Record<string, any>
type Ctx = { on: boolean; scale: number; clock?: string }

const LIBRARY = ['Fluid', 'Particles', 'Renderer', 'Post']
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
function need(ok: unknown, msg: string): asserts ok {
	if (!ok) throw new Error(msg)
}
const opt = (v: unknown, type: string, d: any, what: string) => {
	need(v === undefined || typeof v === type, `${what} must be a ${type}`)
	return v ?? d
}

export function parseGraph(json: unknown, steps: readonly string[]): Graph {
	need(isObj(json), 'graph must be an object')
	const raw: Obj = structuredClone(json)
	const { version, nodes, output, settings = {}, degrade = [] } = raw
	need(Number.isInteger(version) && version > 0, `bad version: ${version}`)
	need(Array.isArray(nodes), 'nodes must be an array')
	need(isObj(settings), 'settings must be an object')

	const byName = new Map<string, Obj>()
	for (const n of nodes) {
		need(isObj(n) && typeof n.name === 'string' && n.name, 'node needs a name')
		need(!byName.has(n.name), `duplicate node: ${n.name}`)
		need(n.type === 'Clock' || LIBRARY.includes(n.type), `unknown type "${n.type}" on node ${n.name}`)
		byName.set(n.name, n)
	}

	const follow = (name: string, kind: (n: Obj) => boolean, what: string, visit: (n: Obj) => void) => {
		const trail: string[] = []
		for (let cur: string | undefined = name; cur !== undefined; ) {
			need(!trail.includes(cur), `${what} cycle at ${cur}`)
			const n = byName.get(cur)
			need(n && kind(n), `unknown ${what} "${cur}"`)
			trail.push(cur)
			visit(n)
			cur = n.input
		}
		return trail
	}
	const isClock = (n: Obj) => n.type === 'Clock'
	const clockScale = (name: string) => {
		let s = 1
		follow(name, isClock, 'clock', (n) => void (s *= opt(n.timeScale, 'number', 1, `timeScale of ${n.name}`)))
		return s
	}
	const clocks = new Map<string, number>()
	for (const n of byName.values()) if (isClock(n)) clocks.set(n.name, clockScale(n.name))

	const lib = (n: Obj) => !isClock(n)
	for (const n of byName.values()) if (lib(n)) follow(n.name, lib, 'input', () => {})
	need(typeof output === 'string', 'missing output')
	const chain = follow(output, lib, 'output', () => {}).reverse()

	const seen = new Map<string, Obj>()
	const leaves = new Set<string>()
	let stages: Record<string, Step[]> = {}
	const walk = (list: unknown, out: Step[], ctx: Ctx, declared: Set<string>) => {
		need(Array.isArray(list), 'stage steps must be an array')
		for (const s of list) {
			need(isObj(s) && typeof s.name === 'string' && s.name, 'step needs a name')
			need(!seen.has(s.name), `duplicate step: ${s.name}`)
			seen.set(s.name, s)
			const group = s.type === 'Group'
			need(group || s.type === undefined, `unknown step type "${s.type}" on ${s.name}`)
			const clock = s.clock ?? ctx.clock
			need(clock === undefined || clocks.has(clock), `unknown clock "${clock}" on ${s.name}`)
			const next: Ctx = {
				on: ctx.on && opt(s.enabled, 'boolean', true, `enabled of ${s.name}`),
				scale: ctx.scale * opt(s.timeScale, 'number', 1, `timeScale of ${s.name}`),
				clock,
			}
			if (group) {
				need(Array.isArray(s.children), `group ${s.name} needs children`)
				walk(s.children, out, next, declared)
				continue
			}
			for (const a of opt(s.after, 'object', [], `after of ${s.name}`)) {
				need(declared.has(a), `step ${s.name} runs after "${a}", which is not declared earlier in its stage`)
			}
			declared.add(s.name)
			leaves.add(s.name)
			if (next.on) out.push({ name: s.name, timeScale: next.scale * (clock === undefined ? 1 : clocks.get(clock)!) })
		}
	}
	const compile = () => {
		seen.clear()
		stages = {}
		for (const n of byName.values()) {
			if (n.type !== 'Renderer' || n.stages === undefined) continue
			need(isObj(n.stages), `stages of ${n.name} must be an object`)
			need(n.clock === undefined || clocks.has(n.clock), `unknown clock "${n.clock}" on ${n.name}`)
			for (const [stage, list] of Object.entries<unknown>(n.stages)) {
				walk(list, (stages[stage] ??= []), { on: true, scale: 1, clock: n.clock }, new Set())
			}
		}
		return stages
	}
	compile()
	need(Array.isArray(degrade), 'degrade must be an array')
	for (const d of degrade) need(seen.has(d), `unknown degrade step "${d}"`)

	const reg = new Set<string>()
	for (const s of steps) {
		need(!reg.has(s), `duplicate registered step: ${s}`)
		reg.add(s)
		need(leaves.has(s), `registered step missing from graph: ${s}`)
	}
	for (const s of leaves) need(reg.has(s), `step not registered: ${s}`)
	const find = (name: string) => {
		const s = seen.get(name)
		need(s, `unknown step "${name}"`)
		return s
	}
	const graph: Graph = {
		version: version as number,
		stages,
		chain,
		settings,
		degrade: [...degrade],
		stepNames: [...seen.keys()],
		setEnabled(name, enabled) {
			find(name).enabled = enabled
			graph.stages = compile()
		},
		isEnabled: (name) => find(name).enabled !== false,
		toJSON: () => structuredClone({ ...raw, settings }),
	}
	return graph
}
