import type { MountHandle } from "../shell/index.ts";

export type Vec2Like = [number, number] | { x: number; y: number };
export type Vec3Like = [number, number, number] | { x: number; y: number; z: number };
export type Vec4Like = [number, number, number, number] | { x: number; y: number; z: number; w: number };
export type RangeLike = [number, number] | { min: number; max: number };

export type ColorRGBA = { r: number; g: number; b: number; a: number };
export type ColorFormat =
  | "hex" | "hexa" | "rgb" | "rgba" | "hsl" | "hsla"
  | "rgb01" | "rgba01" | "rgb255" | "rgba255"
  | "obj01" | "obj01a" | "obj255" | "obj255a";
export type ColorValue =
  | string
  | [number, number, number]
  | [number, number, number, number]
  | { r: number; g: number; b: number; a?: number };

export type CurvePoint = { x: number; y: number };
export type CurveInterpolation = "smooth" | "linear";
export type CurveData = { points: CurvePoint[]; interpolation?: CurveInterpolation };
export type BezierTuple = [number, number, number, number];
export type CurveValue = CurveData | BezierTuple;

export type SelectOption<T = unknown> = { label: string; value: T; disabled?: boolean };
export type SelectOptions<T = unknown> =
  | readonly SelectOption<T>[]
  | readonly (string | number)[]
  | Record<string, T>;

export type PanelLayout = "desktop" | "mobile";
export type PanelView = "expanded" | "collapsed";
export type SheetDetent = "closed" | "peek" | "half" | "full";
export type ThemeMode = "dark" | "light" | "auto";

export type BaseSchema = {
  label?: string;
  disabled?: boolean;
  hint?: string;
  onChange?: (value: any) => void;
};

export type NumberSchema = BaseSchema & {
  type: "number";
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  unit?: string;
  scale?: "linear" | "log";
  slider?: boolean;
};

export type RangeSchema = BaseSchema & {
  type: "range";
  min: number;
  max: number;
  step?: number;
  precision?: number;
  unit?: string;
  minGap?: number;
};

export type ToggleSchema = BaseSchema & { type: "toggle"; onLabel?: string; offLabel?: string };
export type CheckboxSchema = BaseSchema & { type: "checkbox" };

export type TextSchema = BaseSchema & {
  type: "text";
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  readonly?: boolean;
};

export type SelectSchema = BaseSchema & {
  type: "select" | "segmented";
  options: SelectOptions;
  searchable?: boolean;
  variant?: "dropdown" | "segmented";
};

export type Vec2Schema = BaseSchema & {
  type: "vec2";
  min?: number | [number, number];
  max?: number | [number, number];
  step?: number;
  precision?: number;
  lockable?: boolean;
  pad?: boolean;
  joystick?: boolean;
  invertY?: boolean;
  labels?: [string, string];
};

export type Vec3Schema = BaseSchema & {
  type: "vec3";
  min?: number | [number, number, number];
  max?: number | [number, number, number];
  step?: number;
  precision?: number;
  lockable?: boolean;
  normalize?: boolean;
  pad?: boolean;
  labels?: [string, string, string];
};

export type Vec4Schema = BaseSchema & {
  type: "vec4";
  min?: number | [number, number, number, number];
  max?: number | [number, number, number, number];
  step?: number;
  precision?: number;
  normalize?: boolean;
  labels?: [string, string, string, string];
};

export type ColorSchema = BaseSchema & {
  type: "color";
  format?: ColorFormat;
  alpha?: boolean;
  swatches?: readonly string[];
  eyedropper?: boolean;
};

export type CurveSchema = BaseSchema & {
  type: "curve";
  mode?: "spline" | "bezier";
  interpolation?: CurveInterpolation;
  presets?: boolean;
  expanded?: boolean;
};

export type FolderSchema = BaseSchema & {
  type: "folder";
  expanded?: boolean;
  controls?: Record<string, ControlSchema | unknown>;
};

export type ControlSchema =
  | NumberSchema
  | RangeSchema
  | ToggleSchema
  | CheckboxSchema
  | TextSchema
  | SelectSchema
  | Vec2Schema
  | Vec3Schema
  | Vec4Schema
  | ColorSchema
  | CurveSchema
  | FolderSchema;

export type ControlContext<T = unknown> = {
  id: string;
  label: string;
  key: string;
  path: string;
  initialValue: T;
  get: () => T;
  set: (next: T, opts?: { commit?: boolean; source?: "ui" | "external" }) => void;
  beginTransaction: () => void;
  commitTransaction: () => void;
  reset: () => void;
  announce: (msg: string) => void;
  signal: AbortSignal;
};

export type ControlView = {
  el: HTMLElement;
  sync: (value: unknown) => void;
  setDisabled?: (disabled: boolean) => void;
  dispose?: () => void;
};

export type MonitorOptions = {
  unit?: string;
  format?: (v: unknown) => string;
  graph?: boolean;
  min?: number;
  max?: number;
  samples?: number;
  target?: number;
  interval?: number;
};

export type ButtonOptions = {
  label: string;
  onClick: () => void;
  variant?: "default" | "accent" | "danger";
  disabled?: boolean;
  title?: string;
};

export type FolderOptions = { expanded?: boolean };
export type TabOptions = { label: string; id?: string };

export type PanelContainer = {
  folder(title: string, opts?: FolderOptions): FolderHandle;
  tabs(items: readonly (string | TabOptions)[]): FolderHandle[];
  add(key: string, value: unknown, schema?: ControlSchema): ControlBinding;
  bind<T extends Record<string, unknown>, K extends keyof T & string>(target: T, key: K, schema?: ControlSchema): ControlBinding;
  monitor(label: string, getter: () => unknown, opts?: MonitorOptions): MonitorBinding;
  button(label: string, onClick: () => void, opts?: Omit<ButtonOptions, "label" | "onClick">): HTMLElement;
  buttons(items: readonly ButtonOptions[]): HTMLElement;
  separator(label?: string): HTMLElement;
};

export type ControlBinding = {
  key: string;
  path: string;
  el: HTMLElement;
  refresh(): void;
  reset(): void;
  setDisabled(disabled: boolean): void;
};

export type MonitorBinding = { el: HTMLElement; sample(): void };

export type FolderHandle = PanelContainer & {
  el: HTMLElement;
  title: string;
  setExpanded(expanded: boolean): void;
  isExpanded(): boolean;
};

export type PanelOptions = {
  title?: string;
  container?: HTMLElement;
  signal?: AbortSignal;
  theme?: ThemeMode;
  collapsed?: boolean;
  detent?: SheetDetent;
  width?: number;
  searchable?: boolean;
  refreshMs?: number;
};

export type Panel = PanelContainer & {
  el: HTMLElement;
  signal: AbortSignal;
  layout: PanelLayout;
  view: PanelView;
  detent: SheetDetent;
  setView(view: PanelView): void;
  setDetent(detent: SheetDetent): void;
  setTheme(theme: ThemeMode): void;
  setPillText(text: string): void;
  setFooter(node: HTMLElement): void;
  setHeaderWidget(node: HTMLElement): void;
  refresh(): void;
  resetAll(): void;
  undo(): void;
  redo(): void;
  announce(msg: string): void;
  toast(msg: string): void;
  registerBinding(binding: ControlBinding): void;
  destroy(): void;
};

export type AttachOptions = {
  title?: string;
  container?: HTMLElement;
  theme?: ThemeMode;
  collapsed?: boolean;
  detent?: SheetDetent;
  width?: number;
  searchable?: boolean;
  refreshMs?: number;
  schema?: Record<string, ControlSchema>;
  setup?: (panel: Panel, handle: MountHandle) => void;
};

export type DebugHandle = {
  panel: Panel;
  setPassTimings(next: Record<string, number>): void;
  refresh(): void;
  destroy(): void;
};
