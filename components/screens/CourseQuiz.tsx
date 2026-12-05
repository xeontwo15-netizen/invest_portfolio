'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import styles from './CourseQuiz.module.css';

/**
 * Квиз уровня: четыре варианта на вопрос, проверка на сервере.
 *
 * Почему проверка на сервере: правильные ответы и объяснения не попадают в
 * бандл, поэтому «подсмотреть» их нельзя — ни в коде страницы, ни в сети до
 * отправки. Клиент присылает только выбранные индексы.
 *
 * Состояния экрана:
 *   answering   — показываем вопросы (один за раз), кнопка «Проверить» активна,
 *                 когда выбраны все ответы;
 *   submitting  — запрос ушёл, кнопки заблокированы («Проверяем…»);
 *   result      — маскот комментирует результат, под каждым вопросом зелёная
 *                 или красная метка и объяснение;
 *   error       — сеть/сервер подвели: сообщение и кнопка «Повторить отправку»,
 *                 ответы не теряются;
 *   locked      — уровень недоступен (тариф, возраст, не пройден предыдущий).
 */

export type QuizQuestionView = {
  id: string;
  question: string;
  options: [string, string, string, string];
};

export type AnswerResultView = {
  questionId: string;
  correct: boolean;
  correctIndex: number;
  explanation: string;
};

export type QuizResultView = {
  score: number;
  total: number;
  badge: 'bronze' | 'silver' | 'gold' | null;
  points: number;
  passed: boolean;
  feedback: { mood: 'success' | 'explain' | 'error'; text: string };
  results: AnswerResultView[];
};

export type CourseQuizProps = {
  courseId: string;
  levelId: string;
  questions: QuizQuestionView[];
  /** Уже сохранённый результат (если урок проходили раньше). */
  bestScore?: number | null;
  submitUrl?: string;
};

type Phase = 'answering' | 'submitting' | 'result' | 'error';

export function CourseQuiz({
  courseId,
  levelId,
  questions,
  bestScore,
  submitUrl = '/api/child/course',
}: CourseQuizProps) {
  const [phase, setPhase] = useState<Phase>('answering');
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<QuizResultView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answeredCount = Object.keys(answers).length;
  const allAnswered = answeredCount === questions.length;
  const progress = Math.round((answeredCount / Math.max(1, questions.length)) * 100);

  function choose(questionId: string, optionIndex: number): void {
    if (phase !== 'answering') return;
    setAnswers((previous) => ({ ...previous, [questionId]: optionIndex }));
  }

  async function submit(): Promise<void> {
    if (!allAnswered) {
      setError('Ответь на все вопросы — тогда увидим результат.');
      return;
    }

    setPhase('submitting');
    setError(null);

    try {
      const response = await fetch(submitUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId,
          levelId,
          answers: Object.entries(answers).map(([questionId, optionIndex]) => ({
            questionId,
            optionIndex,
          })),
        }),
      });

      const payload = (await response.json()) as
        | { data: QuizResultView }
        | { error: { code: string; message: string } };

      if (!response.ok || !('data' in payload)) {
        setError(('error' in payload && payload.error.message) || 'Не удалось проверить ответы');
        setPhase('error');
        return;
      }

      setResult(payload.data);
      setPhase('result');
    } catch {
      setError('Сеть не отвечает. Ответы сохранены — попробуй ещё раз.');
      setPhase('error');
    }
  }

  function restart(): void {
    setAnswers({});
    setResult(null);
    setError(null);
    setPhase('answering');
  }

  const resultById = new Map((result?.results ?? []).map((item) => [item.questionId, item]));

  return (
    <div className={styles.quiz}>
      <header className={styles.header}>
        <div>
          <p className={styles.kicker}>
            {phase === 'result'
              ? `Результат: ${result?.score ?? 0} из ${result?.total ?? questions.length}`
              : `Вопросы: ${Math.min(answeredCount + 1, questions.length)} из ${questions.length}`}
          </p>
          <h2 className={styles.title}>
            {phase === 'result' ? 'Как всё прошло' : 'Проверь себя'}
          </h2>
        </div>
        {bestScore != null ? (
          <span className={styles.best}>
            Лучший результат: {bestScore} из {questions.length}
          </span>
        ) : null}
      </header>

      <ProgressBar
        value={phase === 'result' ? (result?.total ? result.score : 0) : answeredCount}
        max={questions.length}
        tone="accent"
        label="Прогресс квиза"
        valueLabel={phase === 'result' ? undefined : `${progress} %`}
        size="sm"
        className={styles.progress}
      />

      {phase === 'result' && result ? (
        <div className={styles.result}>
          <Mascot pose={result.feedback.mood} size={132} className={styles.mascot} />
          <div className={styles.resultText}>
            <p className={styles.feedback}>{result.feedback.text}</p>
            <p className={styles.points}>
              +{result.points} баллов
              {result.badge ? ` · бейдж «${badgeLabel(result.badge)}»` : ''}
              {!result.passed ? ' · пока мало, попробуй ещё раз' : ''}
            </p>
          </div>
        </div>
      ) : null}

      <ol className={styles.questions}>
        {questions.map((question, index) => {
          const checked = resultById.get(question.id);
          const chosen = answers[question.id];

          return (
            <li
              key={question.id}
              className={`${styles.question} ${checked?.correct ? styles.correct : ''} ${
                checked && !checked.correct ? styles.wrong : ''
              }`}
            >
              <p className={styles.questionText}>
                <span className={styles.number}>{index + 1}</span>
                {question.question}
              </p>

              <div className={styles.options}>
                {question.options.map((option, optionIndex) => {
                  const isChosen = chosen === optionIndex;
                  const isRight = checked?.correctIndex === optionIndex;

                  return (
                    <button
                      key={option}
                      type="button"
                      className={`${styles.option} ${isChosen ? styles.optionChosen : ''} ${
                        isRight ? styles.optionRight : ''
                      } ${checked && isChosen && !checked.correct ? styles.optionWrong : ''}`}
                      onClick={() => choose(question.id, optionIndex)}
                      disabled={phase !== 'answering'}
                      aria-pressed={isChosen}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>

              {checked ? (
                <p className={styles.explanation}>
                  {checked.correct ? '✓ Верно. ' : '✗ Не совсем. '}
                  {checked.explanation}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>

      {error ? <p className={styles.error}>{error}</p> : null}

      <footer className={styles.footer}>
        {phase === 'result' ? (
          <Button variant="secondary" onClick={restart} type="button">
            Пройти ещё раз
          </Button>
        ) : (
          <Button
            onClick={() => void submit()}
            loading={phase === 'submitting'}
            loadingText="Проверяем…"
            disabled={!allAnswered && answeredCount <= 0}
            type="button"
            size="lg"
          >
            {phase === 'error' ? 'Повторить отправку' : 'Проверить'}
          </Button>
        )}
        <p className={styles.hint}>
          {result
            ? result.badge
              ? 'Бейдж сохранён в твоём профиле.'
              : 'Пройди уровень, чтобы открыть следующий.'
            : 'Отвечай как думаешь — ошибка здесь ничего не стоит.'}
        </p>
      </footer>
    </div>
  );
}

function badgeLabel(badge: NonNullable<QuizResultView['badge']>): string {
  return badge === 'gold' ? 'золото' : badge === 'silver' ? 'серебро' : 'бронза';
}
