import { useState, useRef, useCallback, useEffect } from 'react';
import {
  extractRomanTokenBeforeCaret,
  getTransliterationSuggestions,
} from '../utils/transliterationEngine';

/**
 * Shared hook for inline transliteration across all text editors
 * (horizontal layer textarea, horizontal draft textarea, and VectorTextRenderer).
 */
export function useTransliterationInput({
  inputLanguage = 'en',
  onCommitText,
  inputRef,
  getAnchorElement,
}) {
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [tokenRange, setTokenRange] = useState(null);
  const [anchorRect, setAnchorRect] = useState(null);
  const isComposingRef = useRef(false);
  const dismissedTokenRef = useRef(null);

  const clearSuggestions = useCallback(() => {
    setSuggestions([]);
    setActiveIndex(0);
    setTokenRange(null);
  }, []);

  // Clear suggestions whenever language switches to English or changes
  useEffect(() => {
    if (inputLanguage === 'en') {
      clearSuggestions();
      dismissedTokenRef.current = null;
    }
  }, [inputLanguage, clearSuggestions]);

  const updateAnchorRect = useCallback(() => {
    const el = getAnchorElement?.() || inputRef?.current;
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const rect = el.getBoundingClientRect();
    setAnchorRect({
      left: rect.left,
      top: rect.top,
      bottom: rect.bottom,
      right: rect.right,
      width: rect.width,
      height: rect.height,
    });
  }, [getAnchorElement, inputRef]);

  const refreshSuggestions = useCallback(
    (text, caretPos) => {
      if (inputLanguage === 'en' || isComposingRef.current) {
        clearSuggestions();
        return;
      }
      const extracted = extractRomanTokenBeforeCaret(text, caretPos);
      if (!extracted) {
        dismissedTokenRef.current = null;
        clearSuggestions();
        return;
      }
      if (dismissedTokenRef.current === `${extracted.start}:${extracted.token}`) {
        return;
      }
      dismissedTokenRef.current = null;
      const list = getTransliterationSuggestions(extracted.token, inputLanguage);
      if (list.length === 0) {
        clearSuggestions();
        return;
      }
      setTokenRange({ start: extracted.start, end: extracted.end, token: extracted.token });
      setSuggestions(list);
      setActiveIndex(0);
      updateAnchorRect();
    },
    [inputLanguage, clearSuggestions, updateAnchorRect]
  );

  const commitSuggestion = useCallback(
    (suggestionText, appendSpace = false) => {
      const el = inputRef?.current;
      const currentText = el ? el.value : '';
      if (!tokenRange || !suggestionText) {
        clearSuggestions();
        return false;
      }

      const before = currentText.slice(0, tokenRange.start);
      const after = currentText.slice(tokenRange.end);
      const inserted = appendSpace ? `${suggestionText} ` : suggestionText;
      const nextText = `${before}${inserted}${after}`;
      const nextCaret = before.length + inserted.length;

      onCommitText?.(nextText);
      clearSuggestions();
      dismissedTokenRef.current = null;

      requestAnimationFrame(() => {
        const target = inputRef?.current;
        if (target) {
          target.focus();
          try {
            target.setSelectionRange(nextCaret, nextCaret);
          } catch {
            // Ignore if element does not support selectionRange
          }
        }
      });
      return true;
    },
    [inputRef, tokenRange, onCommitText, clearSuggestions]
  );

  const handleChangeWithTransliteration = useCallback(
    (e) => {
      const nextVal = e.target.value;
      const caret = e.target.selectionStart ?? nextVal.length;

      // Mobile virtual keyboard fallback: if user typed a space after a Roman word
      // without triggering keyDown Space, auto-convert the preceding Roman word + space.
      if (
        inputLanguage !== 'en' &&
        !isComposingRef.current &&
        caret > 1 &&
        nextVal[caret - 1] === ' '
      ) {
        const beforeSpace = nextVal.slice(0, caret - 1);
        const match = beforeSpace.match(/([A-Za-z']+)$/);
        if (match && dismissedTokenRef.current !== `${caret - 1 - match[1].length}:${match[1]}`) {
          const list = getTransliterationSuggestions(match[1], inputLanguage);
          if (list.length > 0) {
            const wordStart = caret - 1 - match[1].length;
            const converted = `${nextVal.slice(0, wordStart)}${list[0]} ${nextVal.slice(caret)}`;
            const nextCaret = wordStart + list[0].length + 1;
            onCommitText?.(converted);
            clearSuggestions();
            requestAnimationFrame(() => {
              const target = inputRef?.current;
              if (target) {
                try {
                  target.setSelectionRange(nextCaret, nextCaret);
                } catch {
                  // Ignore
                }
              }
            });
            return;
          }
        }
      }

      onCommitText?.(nextVal);
      refreshSuggestions(nextVal, caret);
    },
    [inputLanguage, onCommitText, refreshSuggestions, clearSuggestions, inputRef]
  );

  const handleKeyDownWithTransliteration = useCallback(
    (e) => {
      if (inputLanguage === 'en' || isComposingRef.current) return false;
      if (suggestions.length === 0) return false;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
        return true;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return true;
      }
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const chosen = suggestions[activeIndex] ?? suggestions[0];
        commitSuggestion(chosen, false);
        return true;
      }
      if (e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = suggestions[activeIndex] ?? suggestions[0];
        commitSuggestion(chosen, true);
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (tokenRange) {
          dismissedTokenRef.current = `${tokenRange.start}:${tokenRange.token}`;
        }
        clearSuggestions();
        return true;
      }
      return false;
    },
    [inputLanguage, suggestions, activeIndex, commitSuggestion, tokenRange, clearSuggestions]
  );

  const handleCompositionStart = useCallback(() => {
    isComposingRef.current = true;
    clearSuggestions();
  }, [clearSuggestions]);

  const handleCompositionEnd = useCallback(
    (e) => {
      isComposingRef.current = false;
      const val = e.target.value;
      const caret = e.target.selectionStart ?? val.length;
      refreshSuggestions(val, caret);
    },
    [refreshSuggestions]
  );

  const handleSelectOrClickCaret = useCallback(
    (e) => {
      if (inputLanguage === 'en' || isComposingRef.current) return;
      const val = e.target.value;
      const caret = e.target.selectionStart ?? val.length;
      refreshSuggestions(val, caret);
    },
    [inputLanguage, refreshSuggestions]
  );

  return {
    suggestions,
    activeIndex,
    anchorRect,
    tokenRange,
    clearSuggestions,
    commitSuggestion,
    handleChangeWithTransliteration,
    handleKeyDownWithTransliteration,
    handleCompositionStart,
    handleCompositionEnd,
    handleSelectOrClickCaret,
  };
}

