// .ev3 파일 고르기 · 끌어다 놓기
export function pickFile(onFile: (f: File) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.ev3,.py,.llsp3';
  input.addEventListener('change', () => {
    const f = input.files?.[0];
    if (f) onFile(f);
  });
  input.click();
}

/** 화면 어디든 .ev3 를 끌어다 놓으면 연다 */
export function dropZone(target: HTMLElement, onFile: (f: File) => void): void {
  let depth = 0;
  target.addEventListener('dragenter', (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    depth++;
    document.documentElement.classList.add('dropping');
  });
  target.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
  });
  target.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) document.documentElement.classList.remove('dropping');
  });
  target.addEventListener('drop', (e) => {
    e.preventDefault();
    depth = 0;
    document.documentElement.classList.remove('dropping');
    const f = e.dataTransfer?.files?.[0];
    if (f) onFile(f);
  });
}
