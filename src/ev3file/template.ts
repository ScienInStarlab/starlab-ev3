// 새 프로젝트 · 새 프로그램 — EV3 Lab 파일과 같은 꼴(파일 형식 사실 정보)로 직접 만든다.
// LEGO 가 만든 활동 파일(Activity.x3a · 서명 포함)은 넣지 않는다 → docs/findings.md
import { L } from '../i18n';
import { buildProject, type Ev3Project, type ProgramEntry } from './project';
import { escAttr } from './save';
import { escapeName, varNamesOf, varTypeOfVix } from './edit';

export { varNamesOf, varTypeOfVix };

const BOM = '﻿';
const SEQ_T = 'NationalInstruments:SourceModel:DataTypes:X3SequenceWireDataType';
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8');

export function programXml(): string {
  return `${BOM}<?xml version="1.0" encoding="utf-8"?>
<SourceFile Version="1.0.2.10" xmlns="http://www.ni.com/SourceModel.xsd">
    <Namespace Name="Project">
        <VirtualInstrument IsTopLevel="false" IsReentrant="false" Version="1.0.2.0" OverridingModelDefinitionType="X3VIDocument" xmlns="http://www.ni.com/VirtualInstrument.xsd">
            <FrontPanel>
                <fpruntime:FrontPanelCanvas xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:fpruntime="clr-namespace:NationalInstruments.LabVIEW.FrontPanelRuntime;assembly=NationalInstruments.LabVIEW.FrontPanelRuntime" xmlns:Model="clr-namespace:NationalInstruments.SourceModel.Designer;assembly=NationalInstruments.SourceModel" x:Name="FrontPanel" Model:DesignerSurfaceProperties.CanSnapToObjects="True" Model:DesignerSurfaceProperties.SnapToObjects="True" Model:DesignerSurfaceProperties.ShowSnaplines="True" Model:DesignerSurfaceProperties.ShowControlAdorners="True" Width="640" Height="480" />
            </FrontPanel>
            <BlockDiagram Name="__RootDiagram__">
                <StartBlock Id="n1" Bounds="0 0 70 91" Target="X3\\.Lib:StartBlockTest">
                    <ConfigurableMethodTerminal>
                        <Terminal Id="Result" Direction="Output" DataType="Boolean" Hotspot="0.5 1" Bounds="0 0 0 0" />
                    </ConfigurableMethodTerminal>
                    <Terminal Id="SequenceOut" Direction="Output" DataType="${SEQ_T}" Hotspot="1 0.5" Bounds="52 33 18 18" />
                </StartBlock>
            </BlockDiagram>
        </VirtualInstrument>
    </Namespace>
</SourceFile>`;
}

function progRef(file: string): string {
  return `<SourceFileReference StoragePath="${escAttr(file)}" RelativeStoragePath="${escAttr(file)}" OverridingDocumentTypeIdentifier="X3VIDocument" DocumentTypeIdentifier="NationalInstruments.LabVIEW.VI.Modeling.VirtualInstrument" Name="${escAttr(escapeName(file))}" Bindings="Envoy,DefinitionReference,SourceFileReference,X3VIDocument" />`;
}

const EXT = (name: string) => `<DefinitionReference DocumentTypeIdentifier="NationalInstruments.ExternalFileSupport.Modeling.ExternalFileType" Name="${name}" Bindings="Envoy,DefinitionReference,EmbeddedReference,ProjectItemDragDropDefaultService" />`;
const EXT_NS = (name: string) => `    <Namespace Name="${name}">
        <ExternalFile xmlns="http://www.ni.com/ExternalFile.xsd">
            <RelativeStoragePath>${name}</RelativeStoragePath>
            <StoragePath></StoragePath>
        </ExternalFile>
    </Namespace>`;
const LOADER = (name: string, raw: string) => `    <Namespace Name="${name}">
        <LoaderDefinition xmlns="http://www.ni.com/LoaderDefinition.xsd">
            <Type>FolderLoaderDefinition</Type>
            <Name>${raw}</Name>
            <Location />
        </LoaderDefinition>
    </Namespace>`;

export function projectXml(programs: string[]): string {
  return `${BOM}<?xml version="1.0" encoding="utf-8"?>
<SourceFile Version="1.0.2.10" xmlns="http://www.ni.com/SourceModel.xsd">
    <Namespace Name="Default">
        <Project xmlns="http://www.ni.com/Project.xsd">
            <Target DocumentTypeIdentifier="VIVMTarget" Name="VI\\ Virtual\\ Machine">
                <ProjectReference ReferenceName="NationalInstruments.VI.VirtualMachine.Runtime, Version=0.0.0.0" ReferencePath="" />
                <ProjectReference ReferenceName="NationalInstruments.LabVIEW.CoreRuntime, Version=0.0.0.0" ReferencePath="" />
${programs.map((p) => '                ' + progRef(p)).join('\n')}
                <DefinitionReference DocumentTypeIdentifier="NationalInstruments.X3.App.X3FolderLoaderDefinition" Name="vi\\.lib_" Bindings="Envoy,DefinitionReference,EmbeddedReference" />
                ${EXT('___ProjectTitle')}
                ${EXT('___CopyrightYear')}
                <DefinitionReference DocumentTypeIdentifier="NationalInstruments.X3.App.X3FolderLoaderDefinition" Name="vi\\.lib_PBR" Bindings="Envoy,DefinitionReference,EmbeddedReference" />
            </Target>
            <ProjectSettings>
                <NamedGlobalData xmlns="http://www.ni.com/X3NamedGlobalData.xsd" />
                <DaisyChainMode On="False" xmlns="http://www.ni.com/X3ProjectPropertiesModel.xsd" />
            </ProjectSettings>
        </Project>
    </Namespace>
    <Namespace Name="VI\\ Virtual\\ Machine">
        <VIVMTarget xmlns="http://www.ni.com/VIVMTarget.xsd" />
    </Namespace>
${LOADER('vi\\.lib_', 'vi.lib_')}
${EXT_NS('___ProjectTitle')}
${EXT_NS('___CopyrightYear')}
${LOADER('vi\\.lib_PBR', 'vi.lib_PBR')}
</SourceFile>`;
}

/** 빈 프로젝트 — 시작 블록 하나 있는 Program */
export function newProject(title = 'New Project'): Ev3Project {
  const files = new Map<string, Uint8Array>();
  files.set('Project.lvprojx', enc.encode(projectXml(['Program.ev3p'])));
  files.set('Program.ev3p', enc.encode(programXml()));
  files.set('___ProjectTitle', enc.encode(title));
  files.set('___CopyrightYear', enc.encode(String(new Date().getFullYear())));
  const p = buildProject(files, `${title}.ev3`);
  p.title = title;
  p.dirty = true;
  return p;
}

/** 프로젝트에 새 프로그램 넣기 — Project.lvprojx 목록에도 */
export function addProgram(proj: Ev3Project, name: string): ProgramEntry {
  const clean = name.trim().replace(/[\\/:*?"<>|]/g, '_');
  if (!clean) throw new Error(L('프로그램 이름을 넣어 주세요', 'Please enter a program name'));
  ev3NameCheck(clean, 'program');
  const file = clean + '.ev3p';
  if (proj.files.has(file)) throw new Error(L('같은 이름의 프로그램이 있어요', 'A program with that name already exists'));
  proj.files.set(file, enc.encode(programXml()));
  const lv = proj.files.get('Project.lvprojx');
  if (lv) {
    const t = dec.decode(lv);
    // 마지막 프로그램 참조 뒤, 없으면 </Target> 앞
    const refs = [...t.matchAll(/^([ \t]*)<SourceFileReference [^>]*\.ev3p"[^>]*\/>/gm)];
    let out: string;
    if (refs.length) {
      const last = refs[refs.length - 1];
      const at = last.index! + last[0].length;
      const nl = t.includes('\r\n') ? '\r\n' : '\n';
      out = t.slice(0, at) + nl + last[1] + progRef(file) + t.slice(at);
    } else {
      const at = t.indexOf('</Target>');
      if (at < 0) throw new Error(L('Project.lvprojx 를 고칠 수 없어요', "Can't update Project.lvprojx"));
      let s = at;
      while (s > 0 && /[ \t]/.test(t[s - 1])) s--;
      const ind = t.slice(s, at) + '    ';
      out = t.slice(0, s) + ind + progRef(file) + '\n' + t.slice(s);
    }
    proj.files.set('Project.lvprojx', enc.encode(out));
  }
  // 파일 순서: 새 프로그램은 맨 뒤 — 다시 읽음
  const re = buildProject(proj.files, proj.fileName);
  proj.programs = re.programs;
  proj.dirty = true;
  return proj.programs.find((e) => e.file === file)!;
}

const cleanName = (s: string) => s.trim().replace(/[\\/:*?"<>|]/g, '_');

/** EV3 브릭이 받는 이름 — 영문 · 숫자 · 띄어쓰기 · _ - . ( ), 32자까지(한글 이름은 브릭에서 실행되지 않음) */
export const EV3_NAME = /^[A-Za-z0-9 _\-.()]{1,32}$/;

export function ev3NameOk(name: string): boolean {
  return EV3_NAME.test(name.trim());
}

/** 영어 이름이 아니면 오류 */
export function ev3NameCheck(name: string, what: 'project' | 'program'): void {
  if (ev3NameOk(name)) return;
  const ko = what === 'project' ? '프로젝트' : '프로그램';
  throw new Error(L(
    `${ko} 이름은 영어로 써 주세요 — 영문 · 숫자 · 띄어쓰기 · _ - . ( ) 만, 32자까지 (한글 이름은 EV3 브릭에서 실행되지 않아요)`,
    `Please use English for the ${what} name — letters, numbers, spaces and _ - . ( ) only, up to 32 characters (the EV3 brick can't run non-English names)`,
  ));
}

/** 프로젝트 이름 바꾸기 — 안의 제목(___ProjectTitle)과 저장할 파일 이름 */
export function renameProject(proj: Ev3Project, name: string): void {
  const clean = cleanName(name.replace(/\.ev3$/i, ''));
  ev3NameCheck(clean || 'x', 'project');
  if (!clean) throw new Error(L('프로젝트 이름을 넣어 주세요', 'Please enter a project name'));
  proj.title = clean;
  proj.files.set('___ProjectTitle', enc.encode(clean));
  proj.fileName = clean + '.ev3';
  proj.dirty = true;
}

/** 프로그램 이름 바꾸기 — 파일 이름과 Project.lvprojx 목록(순서 그대로). 내 블록은 다른 프로그램이 이름으로 불러서 아직 안 됨 */
export function renameProgram(proj: Ev3Project, entry: ProgramEntry, name: string): ProgramEntry {
  if (entry.myBlock) throw new Error(L('내 블록 이름은 아직 바꿀 수 없어요 (다른 프로그램이 이 이름으로 불러요)', "My Block names can't be changed yet (other programs call it by this name)"));
  const clean = cleanName(name.replace(/\.ev3p$/i, ''));
  ev3NameCheck(clean || 'x', 'program');
  if (!clean) throw new Error(L('프로그램 이름을 넣어 주세요', 'Please enter a program name'));
  const from = entry.file;
  const to = clean + '.ev3p';
  if (to === from) return entry;
  if ([...proj.files.keys()].some((k) => k.toLowerCase() === to.toLowerCase() && k !== from)) throw new Error(L('같은 이름의 프로그램이 있어요', 'A program with that name already exists'));
  const files = new Map<string, Uint8Array>();
  for (const [k, v] of proj.files) files.set(k === from ? to : k, v);
  const lv = files.get('Project.lvprojx');
  if (lv) {
    const t = dec.decode(lv);
    const re = new RegExp(`<SourceFileReference [^>]*StoragePath="${escAttr(from).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*/>`);
    if (!re.test(t)) throw new Error(L('Project.lvprojx 에서 이 프로그램을 찾지 못했어요', "Couldn't find this program in Project.lvprojx"));
    files.set('Project.lvprojx', enc.encode(t.replace(re, progRef(to))));
  }
  proj.files.clear();
  for (const [k, v] of files) proj.files.set(k, v);
  if (proj.dates?.has(from)) {
    const d = proj.dates.get(from)!;
    proj.dates.delete(from);
    proj.dates.set(to, d);
  }
  const rebuilt = buildProject(proj.files, proj.fileName);
  proj.programs = rebuilt.programs;
  proj.dirty = true;
  return proj.programs.find((e) => e.file === to)!;
}

// ───────────────────────── 변수 ─────────────────────────

const escX = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 새 변수 — Project.lvprojx 의 변수 목록(NamedGlobalData)에 넣음. 넣은 이름을 돌려줌 */
export function addVariable(proj: Ev3Project, name: string, type: string): string {
  const n = name.trim();
  if (!n) throw new Error(L('변수 이름을 넣어 주세요', 'Please enter a variable name'));
  if (/["<>&\\/:*?|]/.test(n) || n.length > 40) throw new Error(L('변수 이름에 쓸 수 없는 글자가 있어요 (" < > & \\ / : * ? | 빼고, 40자까지)', 'The variable name has characters that are not allowed (no " < > & \\ / : * ? |, up to 40 characters)'));
  if (proj.variables.some((v) => v.name === n && v.type === type)) return n;
  const line = `<Datum Name="${escX(n)}" Kind="Variable" Type="${escX(type)}" />`;
  const lv = proj.files.get('Project.lvprojx');
  if (lv) {
    const t = new TextDecoder().decode(lv);
    let out: string;
    const open = /<NamedGlobalData\b[^>]*?\/>/.exec(t);
    if (open) out = t.slice(0, open.index) + open[0].replace(/\s*\/>$/, '>') + line + '</NamedGlobalData>' + t.slice(open.index + open[0].length);
    else {
      const at = t.indexOf('</NamedGlobalData>');
      if (at >= 0) out = t.slice(0, at) + line + t.slice(at);
      else {
        const ps = t.indexOf('<ProjectSettings>');
        if (ps < 0) throw new Error(L('Project.lvprojx 를 고칠 수 없어요', "Can't update Project.lvprojx"));
        const k = ps + '<ProjectSettings>'.length;
        out = t.slice(0, k) + '<NamedGlobalData xmlns="http://www.ni.com/X3NamedGlobalData.xsd">' + line + '</NamedGlobalData>' + t.slice(k);
      }
    }
    proj.files.set('Project.lvprojx', enc.encode(out));
  }
  proj.variables.push({ name: n, type });
  proj.dirty = true;
  return n;
}

/**
 * 새 마이 블록 등록 — <이름>.ev3p · <이름>.ev3p.mbxml 을 넣고 Project.lvprojx 목록에도.
 * outerFile · outerText = 함께 바뀐 프로그램(블록을 마이 블록으로 바꾼 쪽).
 */
export function registerMyBlock(proj: Ev3Project, file: string, ev3p: string, mbxml: string, outerFile: string, outerText: string): void {
  const mb = file + '.mbxml';
  const lv = proj.files.get('Project.lvprojx');
  if (lv) {
    let t = dec.decode(lv);
    const nl = t.includes('\r\n') ? '\r\n' : '\n';
    const refs = [...t.matchAll(/^([ \t]*)<SourceFileReference [^>]*\.ev3p"[^>]*\/>/gm)];
    const extLine = `<DefinitionReference DocumentTypeIdentifier="NationalInstruments.ExternalFileSupport.Modeling.ExternalFileType" Name="${escAttr(escapeName(mb))}" Bindings="Envoy,DefinitionReference,EmbeddedReference,ProjectItemDragDropDefaultService" />`;
    if (refs.length) {
      const last = refs[refs.length - 1];
      const at = last.index! + last[0].length;
      t = t.slice(0, at) + nl + last[1] + progRef(file) + nl + last[1] + extLine + t.slice(at);
    } else {
      const at = t.indexOf('</Target>');
      if (at < 0) throw new Error(L('Project.lvprojx 를 고칠 수 없어요', "Can't update Project.lvprojx"));
      let s0 = at;
      while (s0 > 0 && /[ \t]/.test(t[s0 - 1])) s0--;
      const ind = t.slice(s0, at) + '    ';
      t = t.slice(0, s0) + ind + progRef(file) + nl + ind + extLine + nl + t.slice(s0);
    }
    const end = t.lastIndexOf('</SourceFile>');
    if (end < 0) throw new Error(L('Project.lvprojx 를 고칠 수 없어요', "Can't update Project.lvprojx"));
    const ns = `    <Namespace Name="${escAttr(escapeName(mb))}">${nl}        <ExternalFile xmlns="http://www.ni.com/ExternalFile.xsd">${nl}            <RelativeStoragePath>${escAttr(mb)}</RelativeStoragePath>${nl}            <StoragePath></StoragePath>${nl}        </ExternalFile>${nl}    </Namespace>${nl}`;
    t = t.slice(0, end) + ns + t.slice(end);
    proj.files.set('Project.lvprojx', enc.encode(t));
  }
  proj.files.set(file, enc.encode(ev3p));
  proj.files.set(mb, enc.encode(mbxml));
  proj.files.set(outerFile, enc.encode(outerText));
  const re = buildProject(proj.files, proj.fileName);
  proj.programs = re.programs;
  proj.dirty = true;
}

/**
 * 그림(.rgf) · 소리(.rsf) 파일을 프로젝트에 넣음 — EV3 Lab 처럼 Project.lvprojx 에도 적음.
 * 같은 이름(대소문자 무시)이 이미 있으면 그대로 두고 그 이름을 돌려줌.
 */
export function addMediaFile(proj: Ev3Project, fileName: string, bytes: Uint8Array): string {
  if (!/^[^\\/:*?"<>|]+\.(rgf|rsf)$/i.test(fileName)) throw new Error(L('그림(.rgf) · 소리(.rsf) 파일만 넣을 수 있어요', 'Only image (.rgf) and sound (.rsf) files can be added'));
  const had = [...proj.files.keys()].find((k) => k.toLowerCase() === fileName.toLowerCase());
  if (had) return had;
  const lv = proj.files.get('Project.lvprojx');
  if (lv) {
    let t = dec.decode(lv);
    const nl = t.includes('\r\n') ? '\r\n' : '\n';
    const extLine = `<DefinitionReference DocumentTypeIdentifier="NationalInstruments.ExternalFileSupport.Modeling.ExternalFileType" Name="${escAttr(escapeName(fileName))}" Bindings="Envoy,DefinitionReference,EmbeddedReference,ProjectItemDragDropDefaultService" />`;
    const refs = [...t.matchAll(/^([ \t]*)<(?:SourceFileReference|DefinitionReference) [^>]*\/>/gm)];
    if (refs.length) {
      const last = refs[refs.length - 1];
      const at = last.index! + last[0].length;
      t = t.slice(0, at) + nl + last[1] + extLine + t.slice(at);
    } else {
      const at = t.indexOf('</Target>');
      if (at >= 0) {
        let s0 = at;
        while (s0 > 0 && /[ \t]/.test(t[s0 - 1])) s0--;
        const ind = t.slice(s0, at) + '    ';
        t = t.slice(0, s0) + ind + extLine + nl + t.slice(s0);
      }
    }
    const end = t.lastIndexOf('</SourceFile>');
    if (end >= 0) {
      const ns = `    <Namespace Name="${escAttr(escapeName(fileName))}">${nl}        <ExternalFile xmlns="http://www.ni.com/ExternalFile.xsd">${nl}            <RelativeStoragePath>${escAttr(fileName)}</RelativeStoragePath>${nl}            <StoragePath />${nl}        </ExternalFile>${nl}    </Namespace>${nl}`;
      t = t.slice(0, end) + ns + t.slice(end);
    }
    proj.files.set('Project.lvprojx', enc.encode(t));
  }
  proj.files.set(fileName, bytes);
  if (/\.rsf$/i.test(fileName)) proj.sounds.push(fileName);
  else proj.images.push(fileName);
  proj.dirty = true;
  return fileName;
}
