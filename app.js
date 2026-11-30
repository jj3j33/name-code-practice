const element = id => document.getElementById(id);
const viewIds = ['name-step', 'lookup-step', 'practice-step', 'done-step'];
const indicators = document.querySelectorAll('nav li');
const practiceInput = element('practice-input');
const sequenceDisplay = element('sequence');

let nameCharacters = [];
let savedCodes = [];
let practiceIndex = 0;
let sequence = [];
let attempt;

function showView(index) {
  viewIds.forEach((id, position) => { element(id).hidden = index !== position; });
  indicators.forEach((item, position) => {
    if (position === Math.min(index, 2)) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  element(viewIds[index]).querySelector('h1').focus();
}

function feedback(id, message, valid = false) {
  const output = element(id);
  output.textContent = message;
  output.classList.toggle('success', valid);
  output.classList.toggle('error', !valid && !!message);
}

element('name-form').addEventListener('submit', event => {
  event.preventDefault();
  const characters = Array.from(element('name').value.trim());
  if (characters.length !== 2 || !characters.every(character => /\p{Unified_Ideograph}|[〇]/u.test(character))) {
    feedback('name-error', '請輸入名字最後兩個中文字。');
    return;
  }

  if (characters.join('') !== nameCharacters.join('')) {
    element('lookup-form').reset();
    for (const id of ['big5', 'unicode']) {
      element(id).removeAttribute('aria-invalid');
      feedback(id + '-feedback', '');
    }
  }
  nameCharacters = characters;
  feedback('name-error', '');
  element('first-char').textContent = characters[0];
  element('second-char').textContent = characters[1];
  showView(1);
});

element('edit-name').addEventListener('click', () => showView(0));
element('back-codes').addEventListener('click', () => showView(1));

function checkCode(id, character) {
  const input = element(id);
  const big5 = id === 'big5';
  let code = input.value.trim().toUpperCase().replace(/^0X/, '');
  if (!big5) code = code.replace(/^U\+/, '');
  const wellFormed = big5 ? /^[0-9A-F]{4}$/.test(code) : /^[0-9A-F]{4,6}$/.test(code);
  const number = Number.parseInt(code, 16);
  const valid = wellFormed && (big5
    ? big5Codes[code] === character.codePointAt(0)
    : number === character.codePointAt(0));
  input.setAttribute('aria-invalid', String(!valid));

  let message = '字碼正確';
  if (!wellFormed) message = big5 ? '請填入 4 位十六進位字碼。' : '請填入 4 至 6 位十六進位字碼。';
  else if (!valid) message = '這個字碼與「' + character + '」不符，請回全字庫再確認。';
  feedback(id + '-feedback', message, valid);
  return valid ? code : null;
}

element('lookup-form').addEventListener('submit', event => {
  event.preventDefault();
  const codes = [
    checkCode('big5', nameCharacters[0]),
    checkCode('unicode', nameCharacters[1])
  ];
  if (codes.includes(null)) {
    const invalid = element('lookup-form').querySelector('[aria-invalid=true]');
    invalid.focus();
    return;
  }
  savedCodes = codes;
  startPractice(0);
});

function expectedKey(label) {
  if (label === '反引號') return 'Backquote';
  if (label === 'Enter') return 'Enter';
  return /^[0-9]$/.test(label) ? 'Digit' + label : 'Key' + label;
}

function keycap(label) {
  const key = document.createElement('kbd');
  key.textContent = label;
  return key;
}

element('number-row').replaceChildren(...Array.from('1234567890', keycap));

function startPractice(index) {
  practiceIndex = index;
  const big5 = index === 0;
  element('practice-label').textContent = big5 ? '第一字 · Big-5' : '第二字 · Unicode';
  element('target-char').textContent = nameCharacters[index];
  element('next').textContent = big5 ? '練習第二字' : '查看結果';
  const labels = ['反引號', big5 ? 'B' : 'U', ...savedCodes[index]];
  if (!big5) labels.push('Enter');
  sequence = labels.map(expectedKey);
  sequenceDisplay.replaceChildren(...labels.map(keycap));
  resetAttempt();
  showView(2);
}

function paintKeys() {
  Array.from(sequenceDisplay.children).forEach((key, index) => {
    key.dataset.state = index < attempt.position ? 'done' : index === attempt.position ? 'current' : '';
  });
}

function resetAttempt(focus = false) {
  attempt = { position: 0, composing: false, endedWithText: false, pendingRelease: false, error: '', passed: false };
  practiceInput.readOnly = false;
  practiceInput.value = '';
  practiceInput.removeAttribute('aria-invalid');
  element('next').hidden = true;
  feedback('practice-feedback', '');
  paintKeys();
  if (focus) practiceInput.focus();
}

function failAttempt(message) {
  if (attempt.error || attempt.passed) return;
  attempt.error = message;
  practiceInput.setAttribute('aria-invalid', 'true');
  feedback('practice-feedback', message + ' 請按「清除重試」。');
}

function checkKey(event, code) {
  if (event.location === KeyboardEvent.DOM_KEY_LOCATION_NUMPAD || event.code.startsWith('Numpad')) {
    failAttempt('請使用鍵盤上方的數字列和主鍵盤的 Enter。');
    return;
  }
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) {
    failAttempt('請依提示逐鍵按下，每個鍵只按一次。');
    return;
  }
  if (code !== sequence[attempt.position]) {
    failAttempt('按鍵順序與提示不符。');
    return;
  }
  attempt.position += 1;
  paintKeys();
}

practiceInput.addEventListener('keydown', event => {
  if (!attempt || attempt.passed || attempt.error || !event.isTrusted || event.key === 'Tab') return;
  if (attempt.pendingRelease) {
    failAttempt('瀏覽器未能辨識這次輸入的完整實體按鍵。');
    return;
  }
  if (!event.code || event.code === 'Unidentified') {
    attempt.pendingRelease = true;
    return;
  }
  checkKey(event, event.code);
});

practiceInput.addEventListener('keyup', event => {
  if (!attempt?.pendingRelease || attempt.error || !event.isTrusted || event.key === 'Process') return;
  attempt.pendingRelease = false;
  let code = event.code;
  // Microsoft Bopomofo in Edge can send a second keyup with a Windows virtual key
  // but no physical code. Only use the explicitly distinguishable virtual keys.
  if (!code || code === 'Unidentified') {
    const virtualKey = event.keyCode;
    if (virtualKey >= 48 && virtualKey <= 57) code = 'Digit' + (virtualKey - 48);
    else if (virtualKey >= 96 && virtualKey <= 105) code = 'Numpad' + (virtualKey - 96);
    else if (virtualKey >= 65 && virtualKey <= 90) code = 'Key' + String.fromCharCode(virtualKey);
    else if (virtualKey === 192 && event.key === '`') code = 'Backquote';
    else if (virtualKey === 13 && event.key === 'Enter' && event.location !== 3) code = 'Enter';
  }
  if (code?.startsWith('Numpad')) {
    failAttempt('請使用鍵盤上方的數字列和主鍵盤的 Enter。');
    return;
  }
  checkKey(event, code);
  if (practiceInput.value === nameCharacters[practiceIndex]) evaluateCommit();
});

for (const type of ['paste', 'drop']) {
  practiceInput.addEventListener(type, event => {
    event.preventDefault();
    failAttempt('請用微軟注音鍵入整組字碼。');
  });
}

practiceInput.addEventListener('compositionstart', event => {
  if (event.isTrusted && attempt) attempt.composing = true;
});

practiceInput.addEventListener('compositionend', event => {
  if (!event.isTrusted || !attempt) return;
  attempt.composing = false;
  attempt.endedWithText = !!event.data;
  const currentAttempt = attempt;
  setTimeout(() => {
    if (attempt === currentAttempt && currentAttempt.endedWithText) evaluateCommit();
  }, 0);
});

practiceInput.addEventListener('input', event => {
  if (!event.isTrusted || !attempt) return;
  if (event.inputType === 'insertFromPaste' || event.inputType === 'insertFromDrop' || event.inputType === 'insertReplacementText') {
    failAttempt('請用微軟注音鍵入整組字碼。');
    return;
  }
  if (attempt.pendingRelease && practiceInput.value === nameCharacters[practiceIndex]) {
    const currentAttempt = attempt;
    setTimeout(() => {
      if (attempt === currentAttempt && attempt.pendingRelease && practiceInput.value === nameCharacters[practiceIndex]) {
        const key = sequence[attempt.position] === 'Enter' ? ' Enter' : '實體按鍵';
        failAttempt('已打出正確的字，但瀏覽器未能確認這次的' + key + '。');
      }
    }, 700);
  }
  if (!attempt.pendingRelease && (attempt.endedWithText || /\p{Unified_Ideograph}|[〇]/u.test(practiceInput.value))) evaluateCommit();
});

practiceInput.addEventListener('blur', () => {
  if (attempt && attempt.position > 0 && !attempt.passed && !attempt.error) {
    failAttempt('這次輸入已中斷。');
  }
});

function evaluateCommit() {
  if (attempt.error || attempt.passed || attempt.pendingRelease || !practiceInput.value) return;
  const target = nameCharacters[practiceIndex];
  if (attempt.position !== sequence.length) {
    failAttempt('未收到這次輸入的完整指定按鍵，無法驗證。');
  } else if (practiceInput.value !== target) {
    failAttempt('輸入結果與「' + target + '」不符。');
  } else {
    attempt.passed = true;
    practiceInput.readOnly = true;
    feedback('practice-feedback', '已確認按鍵順序與輸入結果正確。', true);
    element('next').hidden = false;
    element('next').focus();
  }
}

element('retry').addEventListener('click', () => resetAttempt(true));

element('next').addEventListener('click', () => {
  if (!attempt.passed) return;
  if (practiceIndex === 0) startPractice(1);
  else {
    element('done-name').textContent = nameCharacters.join('');
    showView(3);
  }
});

element('restart').addEventListener('click', () => {
  nameCharacters = [];
  savedCodes = [];
  element('name-form').reset();
  element('lookup-form').reset();
  element('done-name').textContent = '';
  resetAttempt();
  showView(0);
});
