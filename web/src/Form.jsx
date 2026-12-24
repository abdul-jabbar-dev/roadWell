// The parts that the form of every window is made of, so that they all look and answer the same way.
import { cloneElement, createContext, isValidElement, useContext, useId, useRef, useState } from 'react';

/** What a form tells the window it is in: `changed` (a ref), and `leave()`, which asks first when something would be lost. */
export const WindowContext = createContext({ changed: { current: false }, leave: () => {} });

/** For a phone number. The server has the same rule. */
export const PHONE = { type: 'tel', pattern: '\\+?[0-9 \\-]{6,20}', title: 'Write a phone number, like 01700000000.', placeholder: 'e.g. 01700000000' };

const count = (n) => Number(n).toLocaleString('en-IN');
/** In our words, because a browser says it in a bubble that is gone after a moment. */
function whatIsWrong(el) {
  const v = el.validity, date = el.type === 'date';
  if (v.valueMissing) return el.matches('select, [type=radio]') ? 'Choose one.' : el.type === 'file' ? 'Choose a file.' : date ? 'Choose a date.' : 'Fill this in.';
  if (v.badInput) return date ? 'Choose a date.' : 'Write a number.';
  if (v.typeMismatch) return 'Write the whole address, like name@example.com.';
  if (v.tooShort) return `Write at least ${el.minLength} characters.`;
  if (v.rangeUnderflow) return date ? 'Choose a later date.' : `Write ${count(el.min)} or more.`;
  if (v.rangeOverflow) return date ? 'Choose an earlier date.' : `Write ${count(el.max)} or less.`;
  return (v.patternMismatch && el.title) || el.validationMessage;
}
const useWrong = () => {
  const [wrong, setWrong] = useState('');
  return [wrong, { onInvalidCapture: (e) => setWrong(whatIsWrong(e.target)), onChange: () => setWrong('') }];
};
const Below = ({ id, wrong, hint }) => (wrong || hint ? <small id={id} className={wrong ? 'wrong' : 'help'}>{wrong || hint}</small> : null);
const Said = ({ label, optional }) => <>{label}{optional && <i> (optional)</i>}</>;

/** One question with one box. `hint`: below it. `before`, `after`: the unit, inside the box. */
export function Field({ label, optional, hint, before, after, children }) {
  const id = useId(), name = `${id}n`, [wrong, watch] = useWrong();
  // Named by its words alone, not by a unit or a button that also stands in the label.
  const box = isValidElement(children) ? cloneElement(children, { 'aria-labelledby': children.props['aria-label'] ? undefined : name, 'aria-invalid': wrong ? true : undefined, 'aria-describedby': wrong || hint ? id : undefined }) : children;
  return (
    <div className="field" {...watch}>
      <label><span id={name} className="ask"><Said label={label} optional={optional} /></span>{before || after ? <span className="boxed">{before && <b>{before}</b>}{box}{after && <b>{after}</b>}</span> : box}</label>
      <Below id={id} wrong={wrong} hint={hint} />
    </div>
  );
}

/** One question with several answers to press. */
export function Group({ label, optional, hint, children }) {
  const id = useId(), [wrong, watch] = useWrong();
  return <fieldset className="field" aria-describedby={wrong || hint ? id : undefined} {...watch}><legend className="ask"><Said label={label} optional={optional} /></legend>{children}<Below id={id} wrong={wrong} hint={hint} /></fieldset>;
}
/** A few short answers, all of them in sight. `options`: [[value, text]]. */
export function Choice({ options, value, onChange, ...group }) {
  const name = useId();
  return <Group {...group}><div className="choices">{options.map(([k, text]) => <label key={k} className={k === value ? 'on' : undefined}><input type="radio" name={name} checked={k === value} onChange={() => onChange(k)} />{text}</label>)}</div></Group>;
}
/** An answer that needs a line of explanation. The rest goes to its checkbox, or with `type="radio"` its radio button. */
export const Option = ({ title, children, ...input }) => (
  <label className={`option${input.checked ? ' on' : ''}${input.disabled ? ' off' : ''}`}><input type="checkbox" {...input} /><span><strong>{title}</strong>{children && <small>{children}</small>}</span></label>
);
export const Check = ({ children, ...input }) => <label className="check"><input type="checkbox" {...input} /><span>{children}</span></label>;

/** Questions that belong together. */
export const Part = ({ title, children }) => <section className="part">{title && <h3>{title}</h3>}{children}</section>;
/** What most people can skip. `now`: what is filled in, seen while it is closed. */
export const More = ({ title, now, open, children }) => <details className="more" open={open}><summary><span><strong>{title}</strong>{now && <small>{now}</small>}</span></summary><div className="part">{children}</div></details>;
/** From one place to another, drawn as a route is on the map: a stop, a line, a stop. */
export const Way = ({ from, to }) => <div className="way"><div>{from}</div><div>{to}</div></div>;

export function PasswordInput(props) {
  const [seen, setSeen] = useState(false);
  return <span className="boxed"><input {...props} type={seen ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} /><button type="button" className="link" aria-pressed={seen} aria-label="Show the password" onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button></span>;
}

/** The end of a window. It stays in sight while the rest is scrolled. */
export const Foot = ({ error, children }) => <div className="foot">{error && <div className="error" role="alert">{error}</div>}<div className="foot-row">{children}</div></div>;

/**
 * A form in a window. `onSave` does the work, and throws an Error with the words to show when it fails.
 * `submit` says what the button does; it can always be pressed, and then the first box that is not right is shown, with the reason below it.
 */
export function Form({ onSave, submit, saving = 'Saving…', cancel = 'Cancel', children }) {
  const { changed, leave } = useContext(WindowContext);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = useRef(false);
  /** The browser names every box that is not right, from the top. */
  const invalid = (e) => {
    e.preventDefault(); // no bubble
    if (shown.current) return;
    shown.current = true;
    setTimeout(() => { shown.current = false; });
    const el = e.target, shut = el.closest('details:not([open])');
    if (shut) shut.open = true;
    el.focus({ preventScroll: true });
    (el.closest('.field') ?? el).scrollIntoView({ block: 'center' });
  };
  async function go(e) {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try { await onSave(); changed.current = false; } catch (e2) { setError(e2.message); }
    setBusy(false);
  }
  return (
    <form className="form" onSubmit={go} onInvalidCapture={invalid} onChange={() => { changed.current = true; }}>
      {children}
      <Foot error={error}>{cancel && <button type="button" className="ghost" onClick={leave}>{cancel}</button>}<button disabled={busy}>{busy ? saving : submit}</button></Foot>
    </form>
  );
}
