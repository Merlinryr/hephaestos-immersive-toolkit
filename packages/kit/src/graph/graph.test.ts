import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGraph } from './index.ts'

const STEPS = ['MoveCamera', 'WriteUniforms', 'Shade', 'Bloom']
const base = () => ({
	version: 1,
	nodes: [
		{ name: 'time', type: 'Clock', timeScale: 1 },
		{ name: 'slow', type: 'Clock', input: 'time', timeScale: 0.5 },
		{ name: 'fluid', type: 'Fluid' },
		{
			name: 'main',
			type: 'Renderer',
			input: 'fluid',
			clock: 'time',
			stages: {
				update: [{ name: 'MoveCamera' }, { name: 'WriteUniforms', after: ['MoveCamera'] }],
				draw: [
					{ name: 'Shade', clock: 'slow', timeScale: 2 },
					{ type: 'Group', name: 'Quality', enabled: true, timeScale: 3, children: [{ name: 'Bloom', enabled: false }] },
				],
			},
		},
		{ name: 'post', type: 'Post', input: 'main' },
	] as any[],
	output: 'post',
	settings: { exposure: 1 } as any,
})
const bad = (mut: (g: ReturnType<typeof base>) => void, re: RegExp, steps: readonly string[] = STEPS) => {
	const g = base()
	mut(g)
	assert.throws(() => parseGraph(g, steps), re)
}
const renderer = (g: ReturnType<typeof base>) => g.nodes[3]

test('ordering, chain, time scale, settings', () => {
	const g = parseGraph(base(), STEPS)
	assert.equal(g.version, 1)
	assert.deepEqual(g.chain, ['fluid', 'main', 'post'])
	assert.deepEqual(g.settings, { exposure: 1 })
	assert.deepEqual(g.stages.update, [
		{ name: 'MoveCamera', timeScale: 1 },
		{ name: 'WriteUniforms', timeScale: 1 },
	])
	assert.deepEqual(g.stages.draw, [{ name: 'Shade', timeScale: 1 }])
})

test('groups multiply scales, inherit clock, disabled group hides children', () => {
	const g = base()
	renderer(g).stages.draw = [
		{ type: 'Group', name: 'Quality', timeScale: 3, clock: 'slow', children: [{ name: 'Bloom', timeScale: 2 }, { name: 'Shade' }] },
	]
	assert.deepEqual(parseGraph(g, STEPS).stages.draw, [
		{ name: 'Bloom', timeScale: 3 },
		{ name: 'Shade', timeScale: 1.5 },
	])
	renderer(g).stages.draw[0].enabled = false
	assert.deepEqual(parseGraph(g, STEPS).stages.draw, [])
})

test('settings default to {}', () => {
	const g = base()
	delete g.settings
	assert.deepEqual(parseGraph(g, STEPS).settings, {})
})

test('top level', () => {
	assert.throws(() => parseGraph(null, STEPS), /object/)
	for (const v of [undefined, 0, -1, 1.5, '1']) bad((g) => ((g as any).version = v), /version/)
	bad((g) => ((g as any).nodes = {}), /nodes/)
	bad((g) => (g.settings = []), /settings/)
	bad((g) => (g.settings = 1), /settings/)
})

test('nodes', () => {
	bad((g) => g.nodes.push({ name: 'x', type: 'Nope' }), /unknown type "Nope" on node x/)
	bad((g) => g.nodes.push({ type: 'Clock' }), /name/)
	bad((g) => g.nodes.push({ name: 'time', type: 'Clock' }), /duplicate node: time/)
})

test('clocks', () => {
	bad((g) => (g.nodes[1].input = 'ghost'), /unknown clock "ghost"/)
	bad((g) => (g.nodes[1].input = 'fluid'), /unknown clock "fluid"/)
	bad((g) => (g.nodes[0].input = 'slow'), /clock cycle/)
	bad((g) => (g.nodes[1].timeScale = 'x'), /timeScale of slow/)
	assert.equal(parseGraph(withClock(), STEPS).stages.update[0].timeScale, 0.25)
})
const withClock = () => {
	const g = base()
	g.nodes[0].timeScale = 0.5
	renderer(g).clock = 'slow'
	return g
}

test('library chain', () => {
	bad((g) => delete (g as any).output, /missing output/)
	bad((g) => ((g as any).output = 'ghost'), /unknown output "ghost"/)
	bad((g) => ((g as any).output = 'time'), /unknown output "time"/)
	bad((g) => (g.nodes[4].input = 'ghost'), /unknown input "ghost"/)
	bad((g) => (g.nodes[4].input = 'time'), /unknown input "time"/)
	bad((g) => (g.nodes[2].input = 'post'), /input cycle/)
})

test('stage steps', () => {
	bad((g) => (renderer(g).stages = 1), /stages of main/)
	bad((g) => (renderer(g).stages.draw = 1), /array/)
	bad((g) => (renderer(g).stages.draw[0].name = ''), /name/)
	bad((g) => (renderer(g).stages.draw[0].type = 'Foo'), /unknown step type "Foo"/)
	bad((g) => (renderer(g).stages.draw[0].enabled = 'no'), /enabled of Shade/)
	bad((g) => (renderer(g).stages.draw[0].timeScale = '2'), /timeScale of Shade/)
	bad((g) => (renderer(g).stages.draw[1].children = undefined), /group Quality needs children/)
	bad((g) => (renderer(g).stages.draw[0].clock = 'ghost'), /unknown clock "ghost" on Shade/)
	bad((g) => (renderer(g).stages.draw[0].clock = 'fluid'), /unknown clock "fluid"/)
	bad((g) => (renderer(g).clock = 'ghost'), /unknown clock "ghost" on main/)
})

test('after', () => {
	bad((g) => (renderer(g).stages.update[0].after = ['WriteUniforms']), /MoveCamera runs after "WriteUniforms"/)
	bad((g) => (renderer(g).stages.update[0].after = ['MoveCamera']), /MoveCamera runs after "MoveCamera"/)
	bad((g) => (renderer(g).stages.update[1].after = ['Shade']), /after "Shade"/)
	bad((g) => (renderer(g).stages.update[1].after = 'MoveCamera'), /after of WriteUniforms/)
})

test('registration', () => {
	bad((g) => (renderer(g).stages.draw[0].name = 'MoveCamera'), /duplicate step: MoveCamera/)
	bad((g) => (renderer(g).stages.draw[1].name = 'Shade'), /duplicate step: Shade/)
	bad(() => {}, /step not registered: Bloom/, ['MoveCamera', 'WriteUniforms', 'Shade'])
	bad(() => {}, /registered step missing from graph: Ghost/, [...STEPS, 'Ghost'])
	bad(() => {}, /duplicate registered step: Shade/, [...STEPS, 'Shade'])
	bad(() => {}, /registered step missing from graph: Quality/, [...STEPS, 'Quality'])
})

test('degrade, setEnabled, isEnabled, toJSON', () => {
	const g = base() as any
	g.degrade = ['Quality', 'Shade']
	const p = parseGraph(g, STEPS)
	assert.deepEqual(p.degrade, ['Quality', 'Shade'])
	assert.deepEqual(p.stepNames, ['MoveCamera', 'WriteUniforms', 'Shade', 'Quality', 'Bloom'])
	assert.equal(p.isEnabled('Bloom'), false)
	p.setEnabled('Bloom', true)
	assert.deepEqual(p.stages.draw.map((s) => s.name), ['Shade', 'Bloom'])
	p.setEnabled('Quality', false)
	assert.deepEqual(p.stages.draw.map((s) => s.name), ['Shade'])
	p.settings.exposure = 2
	const out = p.toJSON() as any
	assert.equal(out.settings.exposure, 2)
	assert.equal(out.nodes[3].stages.draw[1].enabled, false)
	assert.equal(g.nodes[3].stages.draw[1].enabled, true)
	assert.deepEqual(parseGraph(out, STEPS).stages.draw.map((s) => s.name), ['Shade'])
	assert.throws(() => p.setEnabled('Ghost', true), /unknown step "Ghost"/)
	bad((x: any) => (x.degrade = ['Ghost']), /unknown degrade step "Ghost"/)
	bad((x: any) => (x.degrade = 'Shade'), /degrade must be an array/)
})
