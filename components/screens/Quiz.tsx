'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { QuizQuestion } from '@/lib/screens/child';
import styles from './Quiz.module.css';

/**
 * Квиз «Что ты уже знаешь о деньгах».
 *
 * Клиентский компонент — здесь есть состояние ответа, и это оправдано:
 * проверка ответа мгновенная, без запроса к серверу. Вопросы и правильные
 * ответы приходят с сервера (данные), но правильный ответ НЕ отдаётся до
 * выбора — он и так в бандле, поэтому защищать его бессмысленно: это обучение,
 * а не экзамен. Ценность в объяснении, а не в секретности.
 */

export type QuizProps = {
  questions: QuizQuestion[];
  /**
   * Куда записать результат урока. Серверный роут /api/child-progress знает,
   * кому принадлежит прогресс (см. assertChildAccess), поэтому передаём только
   * URL, а не id ребёнка — id на клиенте был бы лишней подсказкой.
   */
  recordUrl?: string;
  /** Идентификатор урока для записи прогресса. */
  lessonId?: string;
};

export function Quiz({ questions, recordUrl, lessonId }: QuizProps) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [finished, setFinished] = useState(false);
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  const question = questions[index];
  const isLast = index === questions.length - 1;
  const isCorrect = selected !== null && question ? selected === question.correctIndex : false;

  async function saveProgress(finalScore: number) {
    if (!recordUrl || !lessonId) return;
    setSaved('saving');
    try {
      const response = await fetch(recordUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lessonId,
          stars: finalScore,
          correct: finalScore,
          total: questions.length,
        }),
      });
      setSaved(response.ok ? 'saved' : 'failed');
    } catch {
      // Прогресс — не критичная вещь: ребёнок прошёл квиз, даже если сеть упала.
      setSaved('failed');
    }
  }

  function check() {
    if (selected === null) return;
    setChecked(true);
    if (isCorrect) setScore((value) => value + 1);
  }

  function next() {
    if (isLast) {
      // score уже включает последний ответ: check() вызван раньше.
      setFinished(true);
      void saveProgress(score);
      return;
    }
    setIndex((value) => value + 1);
    setSelected(null);
    setChecked(false);
  }

  function restart() {
    setIndex(0);
    setSelected(null);
    setChecked(false);
    setScore(0);
    setFinished(false);
    setSaved('idle');
  }

  if (!question) return null;

  if (finished) {
    return (
      <div className={styles.finished}>
        <Mascot pose="success" size={140} />
        <h3 className={styles.finishedTitle}>
          {score === questions.length ? 'Все верно!' : score >= questions.length / 2 ? 'Хороший результат!' : 'Есть чему поучиться'}
        </h3>
        <p className={styles.finishedText}>
          {score} из {questions.length} правильных ответов. Каждый ответ — это одна монетка в копилку понимания.
        </p>
        {saved !== 'idle' ? (
          <p className={styles.savedNote} role="status">
            {saved === 'saved'
              ? 'Результат записан — родитель увидит его в настройках.'
              : saved === 'saving'
                ? 'Записываю результат…'
                : 'Не удалось записать результат, но квиз пройден — попробуйте позже.'}
          </p>
        ) : null}
        <Button variant="primary" onClick={restart}>
          Пройти ещё раз
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.quiz}>
      <div className={styles.top}>
        <span className={styles.counter}>
          Вопрос {index + 1} из {questions.length}
        </span>
        <div className={styles.progress}>
          <ProgressBar
            value={index + (checked ? 1 : 0)}
            max={questions.length}
            tone="accent"
            size="sm"
            label="Прогресс квиза"
            valueLabel={`${score} верно`}
          />
        </div>
      </div>

      <h3 className={styles.question}>{question.question}</h3>

      <div className={styles.options} role="group" aria-label="Варианты ответа">
        {question.options.map((option, optionIndex) => {
          const state = !checked
            ? selected === optionIndex
              ? styles.optionSelected
              : styles.option
            : optionIndex === question.correctIndex
              ? styles.optionCorrect
              : optionIndex === selected
                ? styles.optionWrong
                : styles.option;
          return (
            <button
              key={option}
              type="button"
              className={state}
              aria-pressed={selected === optionIndex}
              disabled={checked}
              onClick={() => setSelected(optionIndex)}
            >
              {option}
            </button>
          );
        })}
      </div>

      {checked ? (
        <div className={isCorrect ? styles.feedbackOk : styles.feedbackWrong} role="status">
          <strong>{isCorrect ? 'Верно!' : 'Почти.'}</strong> {question.explanation}
        </div>
      ) : null}

      <div className={styles.actions}>
        {checked ? (
          <Button variant="primary" onClick={next}>
            {isLast ? 'Показать результат' : 'Дальше'}
          </Button>
        ) : (
          <Button variant="primary" onClick={check} disabled={selected === null}>
            Проверить
          </Button>
        )}
      </div>
    </div>
  );
}
