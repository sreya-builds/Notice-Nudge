import { useEffect, useState, type FormEvent } from "react";
import "./App.css";
import {
  downloadCalendarEvent,
  extractCalendarDeadline,
} from "./lib/calendar";
import { ensureAnonymousUser } from "./lib/firebase";
import {
  analyzeNoticeLocally,
  type NoticeAnalysis,
  type SourceEvidence,
} from "./lib/notice-analysis";
import {
  createSourceBlocks,
  NOTICE_CATEGORIES,
  type NoticeCategory,
  type SourceBlock,
} from "./lib/notice";
import {
  deleteSavedNotice,
  loadSavedNotices,
  saveNotice,
  updateSavedNoticeChecklist,
  type SavedNotice,
} from "./lib/notice-storage";
import {
  isSpeechSupported,
  speakActionPlan,
  stopSpeaking,
} from "./lib/speech";

const SAMPLE_SCHOLARSHIP_NOTICE = [
  "MERIT SCHOLARSHIP NOTICE 2026",
  "",
  "Applications are invited from students who scored at least 70 percent in the previous semester examination.",
  "",
  "Students must submit the completed scholarship form, previous-semester marksheet, income certificate, and college ID card.",
  "",
  "The final date for submission is 15 December 2026, 5:00 PM. Late applications will not be accepted.",
  "",
  "For assistance, contact the Scholarship Cell in Room 204 between 10 AM and 4 PM on working days.",
].join("\n\n");

type SessionState = "loading" | "ready" | "error";
type SaveState = "idle" | "saving" | "saved" | "error";

function EvidenceQuote({ evidence }: { evidence: SourceEvidence }) {
  return (
    <div className="evidence-quote">
      <p>Evidence: {evidence.sourceLabel}</p>
      <blockquote>"{evidence.quote}"</blockquote>
    </div>
  );
}

export default function App() {
  const [sessionState, setSessionState] = useState<SessionState>("loading");
  const [sessionMessage, setSessionMessage] = useState(
    "Creating your private NoticeNudge session...",
  );

  const [title, setTitle] = useState("");
  const [category, setCategory] =
    useState<NoticeCategory>("scholarship");
  const [noticeText, setNoticeText] = useState("");
  const [formError, setFormError] = useState("");
  const [sourceBlocks, setSourceBlocks] = useState<SourceBlock[]>([]);
  const [analysis, setAnalysis] = useState<NoticeAnalysis | null>(null);
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>([]);

  const [userId, setUserId] = useState("");
  const [savedNoticeId, setSavedNoticeId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveMessage, setSaveMessage] = useState("");
  const [savedNotices, setSavedNotices] = useState<SavedNotice[]>([]);
const [showSavedNotices, setShowSavedNotices] = useState(false);
const [isLoadingSavedNotices, setIsLoadingSavedNotices] = useState(false);
const [savedNoticesError, setSavedNoticesError] = useState("");
const [speechSupported] = useState(() => isSpeechSupported());
const [isSpeaking, setIsSpeaking] = useState(false);
const [speechMessage, setSpeechMessage] = useState("");

  useEffect(() => {
    let isMounted = true;

    ensureAnonymousUser()
      .then((user) => {
        if (!isMounted) {
          return;
        }

        setUserId(user.uid);
        setSessionState("ready");
        setSessionMessage(
          "Private student session ready. Your saved notices stay private on this device.",
        );
      })
      .catch((error: unknown) => {
        if (!isMounted) {
          return;
        }

        const message =
          error instanceof Error
            ? error.message
            : "Unknown Firebase connection error.";

        setSessionState("error");
        setSessionMessage(`Firebase connection issue: ${message}`);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
  return () => {
    stopSpeaking();
  };
}, []);

  function resetPreparedNotice() {
    setSourceBlocks([]);
    setAnalysis(null);
    setCompletedTaskIds([]);
    setSavedNoticeId(null);
    setSaveState("idle");
    setSaveMessage("");
    setFormError("");
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanedText = noticeText.trim();

    if (cleanedText.length < 40) {
      setFormError(
        "Please paste a longer notice before preparing your action plan.",
      );
      setSourceBlocks([]);
      setAnalysis(null);
      return;
    }

    const blocks = createSourceBlocks(cleanedText);

    if (blocks.length === 0) {
      setFormError(
        "We could not prepare this notice. Please check the pasted text.",
      );
      setAnalysis(null);
      return;
    }

    setFormError("");
    setSourceBlocks(blocks);
    setCompletedTaskIds([]);
    setSavedNoticeId(null);
    setSaveState("idle");
    setSaveMessage("");

    setAnalysis(
      analyzeNoticeLocally({
        title,
        category,
        sourceBlocks: blocks,
      }),
    );
  }

  function loadSampleNotice() {
    setTitle("Merit Scholarship Notice 2026");
    setCategory("scholarship");
    setNoticeText(SAMPLE_SCHOLARSHIP_NOTICE);
    resetPreparedNotice();
  }

  function clearNotice() {
    setTitle("");
    setCategory("scholarship");
    setNoticeText("");
    resetPreparedNotice();
  }

  function toggleTask(taskId: string) {
    const nextCompletedTaskIds = completedTaskIds.includes(taskId)
      ? completedTaskIds.filter((id) => id !== taskId)
      : [...completedTaskIds, taskId];

    setCompletedTaskIds(nextCompletedTaskIds);

    if (savedNoticeId) {
      updateSavedNoticeChecklist(
        savedNoticeId,
        nextCompletedTaskIds,
      ).catch(() => {
        setSaveState("error");
        setSaveMessage(
          "Your checklist changed locally, but we could not update the saved plan. Please try saving again later.",
        );
      });
    }
  }

  const selectedCategory = NOTICE_CATEGORIES.find(
    (item) => item.value === category,
  );

  const calendarDeadline = analysis?.deadline
    ? extractCalendarDeadline(analysis.deadline.text)
    : null;

  const totalTaskCount = analysis?.tasks.length ?? 0;

  const completedTaskCount = analysis
    ? analysis.tasks.filter((task) => completedTaskIds.includes(task.id))
        .length
    : 0;

  const checklistProgress =
    totalTaskCount === 0
      ? 0
      : Math.round((completedTaskCount / totalTaskCount) * 100);

  function downloadDeadlineReminder() {
    if (!analysis || !analysis.deadline || !calendarDeadline) {
      return;
    }

    downloadCalendarEvent({
      title: `NoticeNudge deadline: ${analysis.title}`,
      description:
        `Original notice evidence: ${analysis.deadline.evidence.quote}\n\n` +
        "Verify this deadline with the official notice or college office.",
      deadline: calendarDeadline,
    });
  }

  async function handleSaveActionPlan() {
    if (!analysis || !userId) {
      setSaveState("error");
      setSaveMessage(
        "Your private Firebase session is still loading. Please wait a moment and try again.",
      );

      return;
    }

    if (savedNoticeId) {
      setSaveState("saved");
      setSaveMessage(
        "This action plan is already saved. Checklist changes save automatically.",
      );
      await refreshSavedNotices();
      return;
    }

    setSaveState("saving");
    setSaveMessage("Saving your private action plan...");

    try {
      const noticeId = await saveNotice({
        uid: userId,
        title: analysis.title,
        category,
        analysis,
        completedTaskIds,
      });

      setSavedNoticeId(noticeId);
      setSaveState("saved");
      setSaveMessage(
        "Action plan saved privately. Your checklist changes will now save automatically.",
      );
    } catch {
      setSaveState("error");
      setSaveMessage(
        "We could not save this action plan. Please check your internet connection and try again.",
      );
    }
  }

  async function refreshSavedNotices() {
  if (!userId) {
    return;
  }

  setIsLoadingSavedNotices(true);
  setSavedNoticesError("");

  try {
    const notices = await loadSavedNotices(userId);
    setSavedNotices(notices);
  } catch {
    setSavedNoticesError(
      "We could not load your saved action plans. Please try again.",
    );
  } finally {
    setIsLoadingSavedNotices(false);
  }
}

async function openSavedNotices() {
  setShowSavedNotices(true);
  await refreshSavedNotices();
}

function openSavedNotice(notice: SavedNotice) {
  setTitle(notice.title);
  setCategory(notice.category);
  setNoticeText("");
  setSourceBlocks([]);
  setAnalysis(notice.analysis);
  setCompletedTaskIds(notice.completedTaskIds);
  setSavedNoticeId(notice.id);
  setSaveState("saved");
  setSaveMessage(
    "Loaded saved action plan. Checklist changes will save automatically.",
  );

  window.scrollTo({
    top: 0,
    behavior: "smooth",
  });
}

async function handleDeleteSavedNotice(notice: SavedNotice) {
  const confirmed = window.confirm(
    `Delete "${notice.title}"? This cannot be undone.`,
  );

  if (!confirmed) {
    return;
  }

  try {
    await deleteSavedNotice(notice.id);

    if (notice.id === savedNoticeId) {
      setSavedNoticeId(null);
      setSaveState("idle");
      setSaveMessage(
        "The saved copy was deleted. You can save this action plan again if needed.",
      );
    }

    await refreshSavedNotices();
  } catch {
    setSavedNoticesError(
      "We could not delete this saved action plan. Please try again.",
    );
  }
}

function handleReadActionPlan() {
  if (!analysis) {
    return;
  }

  if (!speechSupported) {
    setSpeechMessage(
      "Read-aloud is not supported in this browser. Try the latest version of Chrome or Edge.",
    );
    return;
  }

  setIsSpeaking(true);
  setSpeechMessage("Reading your action plan aloud...");

  try {
    speakActionPlan({
      analysis,
      onEnd: () => {
        setIsSpeaking(false);
        setSpeechMessage("Read-aloud finished.");
      },
      onError: () => {
        setIsSpeaking(false);
        setSpeechMessage(
          "Read-aloud could not start. Please check your browser sound settings and try again.",
        );
      },
    });
  } catch {
    setIsSpeaking(false);
    setSpeechMessage(
      "Read-aloud could not start. Please try again in Chrome or Edge.",
    );
  }
}

function handleStopReading() {
  stopSpeaking();
  setIsSpeaking(false);
  setSpeechMessage("Read-aloud stopped.");
}
function formatSavedDate(notice: SavedNotice): string {
  if (!notice.createdAt) {
    return "Saved just now";
  }

  return notice.createdAt.toDate().toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand-block">
          <p className="eyebrow">STUDENT NOTICE-TO-ACTION TOOL</p>
          <h1>
            Notice<span>Nudge</span>
          </h1>
        </div>

        <div className="header-actions">
  <p
    className={`session-badge session-${sessionState}`}
    aria-live="polite"
  >
    {sessionMessage}
  </p>

  <button
    className="saved-plans-button"
    type="button"
    onClick={openSavedNotices}
    disabled={!userId}
  >
    Saved plans
    {savedNotices.length > 0 ? ` (${savedNotices.length})` : ""}
  </button>
</div>
      </header>

      <main className="page-content">
        <section className="hero-card">
          <p className="eyebrow">START WITH ONE NOTICE</p>
          <h2>Turn a confusing college notice into a clear next step.</h2>
          <p>
            Paste a scholarship or placement notice. NoticeNudge will prepare
            source sections and create a source-backed action preview.
          </p>
        </section>

        <section className="notice-workspace">
          {showSavedNotices && (
  <section className="saved-notices-panel">
    <div className="saved-notices-heading">
      <div>
        <p className="eyebrow">PRIVATE HISTORY</p>
        <h2>Your saved action plans</h2>
        <p>
          These saved plans belong only to your current private browser
          session.
        </p>
      </div>

      <button
        className="text-button"
        type="button"
        onClick={() => setShowSavedNotices(false)}
      >
        Close
      </button>
    </div>

    {isLoadingSavedNotices && (
      <p className="saved-notices-status">Loading saved action plans...</p>
    )}

    {savedNoticesError && (
      <p className="form-error" role="alert">
        {savedNoticesError}
      </p>
    )}

    {!isLoadingSavedNotices &&
      !savedNoticesError &&
      savedNotices.length === 0 && (
        <div className="empty-saved-state">
          <p>No saved action plans yet.</p>
          <span>
            Create an action plan, then click “Save action plan privately.”
          </span>
        </div>
      )}

    <div className="saved-notices-list">
      {savedNotices.map((notice) => (
        <article className="saved-notice-card" key={notice.id}>
          <div>
            <p className="saved-category">
              {notice.category === "scholarship"
                ? "Scholarship"
                : "Placement / Internship"}
            </p>

            <h3>{notice.title}</h3>

            <p className="saved-summary">{notice.analysis.summary}</p>

            <small>{formatSavedDate(notice)}</small>
          </div>

          <div className="saved-notice-actions">
            <button
              className="open-saved-button"
              type="button"
              onClick={() => openSavedNotice(notice)}
            >
              Open plan
            </button>

            <button
              className="delete-saved-button"
              type="button"
              onClick={() => handleDeleteSavedNotice(notice)}
            >
              Delete
            </button>
          </div>
        </article>
      ))}
    </div>
  </section>
)}
          <form className="notice-form" onSubmit={handleSubmit}>
            <div className="form-heading">
              <div>
                <p className="eyebrow">NOTICE INPUT</p>
                <h2>Paste an official notice</h2>
              </div>

              <button
                className="sample-button"
                type="button"
                onClick={loadSampleNotice}
              >
                Try a safe sample
              </button>
            </div>

            <label htmlFor="notice-title">
              Notice title <span>(optional)</span>
            </label>

            <input
              id="notice-title"
              type="text"
              value={title}
              placeholder="Example: Merit Scholarship Notice 2026"
              onChange={(event) => {
                setTitle(event.target.value);
                resetPreparedNotice();
              }}
            />

            <fieldset>
              <legend>What kind of notice is this?</legend>

              <div className="category-grid">
                {NOTICE_CATEGORIES.map((item) => (
                  <button
                    className={
                      category === item.value
                        ? "category-option category-selected"
                        : "category-option"
                    }
                    type="button"
                    key={item.value}
                    aria-pressed={category === item.value}
                    onClick={() => {
                      setCategory(item.value);
                      resetPreparedNotice();
                    }}
                  >
                    <strong>{item.label}</strong>
                    <span>{item.description}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="textarea-heading">
              <label htmlFor="notice-text">Official notice text</label>
              <span>{noticeText.length.toLocaleString()} / 12,000</span>
            </div>

            <textarea
              id="notice-text"
              value={noticeText}
              maxLength={12000}
              rows={14}
              placeholder="Paste the full official notice here. Keep paragraph breaks if possible, because they help us show source evidence later."
              onChange={(event) => {
                setNoticeText(event.target.value);
                resetPreparedNotice();
              }}
            />

            <div className="privacy-note">
              <strong>Privacy reminder:</strong> Do not paste Aadhaar numbers,
              bank details, passwords, OTPs, personal marksheets, or another
              student's private information.
            </div>

            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}

            <div className="form-actions">
              <button className="primary-button" type="submit">
                Create my action plan
              </button>

              <button
                className="text-button"
                type="button"
                onClick={clearNotice}
                disabled={!title && !noticeText}
              >
                Clear notice
              </button>
            </div>
          </form>

          <aside className="how-it-works">
            <p className="eyebrow">HOW IT WORKS</p>
            <ol>
              <li>Paste an official college notice.</li>
              <li>NoticeNudge preserves numbered source sections.</li>
              <li>Important guidance includes source evidence.</li>
            </ol>

            <div className="trust-box">
              <strong>Our trust rule</strong>
              <p>
                NoticeNudge should never show an important deadline or document
                requirement without evidence from the original notice.
              </p>
            </div>
          </aside>
        </section>

        {analysis && (
          <section className="action-plan">
            <div className="analysis-heading">
              <div>
                <p className="eyebrow">ACTION PLAN PREVIEW</p>
                <h2>{analysis.title}</h2>
                <p>
                  Category: <strong>{selectedCategory?.label}</strong>
                </p>
              </div>

             <span className="source-count">
  {sourceBlocks.length > 0
    ? `${sourceBlocks.length} source sections`
    : savedNoticeId
      ? "Saved private plan"
      : "Action plan"}
</span>
            </div>

            <p className="analysis-summary">{analysis.summary}</p>

            <div className="analysis-grid">
              <article className="analysis-card deadline-card">
                <p className="card-label">IMPORTANT DEADLINE</p>

                {analysis.deadline ? (
                  <>
                    <h3>{analysis.deadline.text}</h3>

                    {analysis.deadline.needsVerification && (
                      <p className="needs-verification">
                        Date format needs manual verification.
                      </p>
                    )}

                    <EvidenceQuote evidence={analysis.deadline.evidence} />

                    {calendarDeadline ? (
                      <div className="calendar-action">
                        <button
                          className="calendar-button"
                          type="button"
                          onClick={downloadDeadlineReminder}
                        >
                          Download calendar reminder
                        </button>

                        <p>
                          This creates an .ics file for Google Calendar,
                          Outlook, or Apple Calendar.
                        </p>
                      </div>
                    ) : (
                      <p className="calendar-note">
                        Calendar download is available when NoticeNudge
                        recognizes a clear date format.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="missing-result">
                    No clear deadline was found. Check the original notice or
                    contact the college office.
                  </p>
                )}
              </article>

              <article className="analysis-card">
                <p className="card-label">POTENTIAL ELIGIBILITY</p>

                {analysis.eligibility.length > 0 ? (
                  <div className="fact-list">
                    {analysis.eligibility.map((fact) => (
                      <div
                        className="fact-item"
                        key={`${fact.evidence.sourceId}-${fact.text}`}
                      >
                        <p>{fact.text}</p>
                        <EvidenceQuote evidence={fact.evidence} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="missing-result">
                    No clear eligibility statement was found.
                  </p>
                )}
              </article>

              <article className="analysis-card">
                <p className="card-label">DOCUMENTS MENTIONED</p>

                {analysis.documents.length > 0 ? (
                  <ul className="document-list">
                    {analysis.documents.map((document) => (
                      <li
                        key={`${document.text}-${document.evidence.sourceId}`}
                      >
                        <strong>{document.text}</strong>

                        {document.needsVerification && (
                          <span> Verify this requirement in the notice.</span>
                        )}

                        <EvidenceQuote evidence={document.evidence} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="missing-result">
                    No clear document requirement was found.
                  </p>
                )}
              </article>

              <article className="analysis-card">
                <p className="card-label">HELP OR CONTACT</p>

                {analysis.contact ? (
                  <>
                    <p className="contact-result">{analysis.contact.text}</p>
                    <EvidenceQuote evidence={analysis.contact.evidence} />
                  </>
                ) : (
                  <p className="missing-result">
                    No contact information was found.
                  </p>
                )}
              </article>
            </div>

            <section className="checklist-card">
              <div className="checklist-heading">
                <div>
                  <p className="card-label">YOUR CHECKLIST</p>
                  <h3>Take these next steps</h3>
                </div>

                <div className="progress-copy">
                  <strong>
                    {completedTaskCount} of {totalTaskCount} completed
                  </strong>
                  <span>{checklistProgress}%</span>
                </div>
              </div>

              <div
                className="progress-track"
                role="progressbar"
                aria-label="Checklist progress"
                aria-valuemin={0}
                aria-valuemax={totalTaskCount}
                aria-valuenow={completedTaskCount}
              >
                <div
                  className="progress-fill"
                  style={{ width: `${checklistProgress}%` }}
                />
              </div>

              <div className="checklist">
                {analysis.tasks.map((task) => {
                  const isComplete = completedTaskIds.includes(task.id);

                  return (
                    <label
                      className={
                        isComplete
                          ? "checklist-item task-complete"
                          : "checklist-item"
                      }
                      key={task.id}
                    >
                      <input
                        type="checkbox"
                        checked={isComplete}
                        onChange={() => toggleTask(task.id)}
                      />
                      <span>{task.text}</span>
                    </label>
                  );
                })}
              </div>
            </section>

            <section className="save-card">
              <div>
                <p className="card-label">PRIVATE SAVE</p>
                <h3>Keep this action plan for later</h3>
                <p>
                  NoticeNudge saves the action plan and checklist privately to
                  this browser session. It does not save the full raw notice
                  text by default.
                </p>
              </div>

              <button
                className="save-button"
                type="button"
                onClick={handleSaveActionPlan}
                disabled={
                  !userId ||
                  saveState === "saving" ||
                  savedNoticeId !== null
                }
              >
                {saveState === "saving"
                  ? "Saving action plan..."
                  : savedNoticeId
                    ? "Action plan saved"
                    : "Save action plan privately"}
              </button>

              {saveMessage && (
                <p
                  className={`save-message save-message-${saveState}`}
                  role={saveState === "error" ? "alert" : "status"}
                >
                  {saveMessage}
                </p>
              )}
            </section>

            <section className="warning-card">
              <p className="card-label">PLEASE VERIFY</p>
              <ul>
                {analysis.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </section>
            <section className="listen-card">
  <div>
    <p className="card-label">READ ALOUD</p>
    <h3>Listen to your action plan</h3>
    <p>
      NoticeNudge reads this action plan using your browser. No voice recording
      or audio is uploaded or stored.
    </p>
  </div>

  <div className="listen-actions">
    <button
      className="listen-button"
      type="button"
      onClick={handleReadActionPlan}
      disabled={!speechSupported || isSpeaking}
    >
      {isSpeaking ? "Reading action plan..." : "Listen to action plan"}
    </button>

    {isSpeaking && (
      <button
        className="stop-reading-button"
        type="button"
        onClick={handleStopReading}
      >
        Stop reading
      </button>
    )}
  </div>

  {speechMessage && (
    <p className="speech-message" aria-live="polite">
      {speechMessage}
    </p>
  )}
</section>
          </section>
        )}

        {sourceBlocks.length > 0 && (
          <section className="prepared-notice">
            <div className="prepared-heading">
              <div>
                <p className="eyebrow">SOURCE SECTIONS</p>
                <h2>Original notice evidence</h2>
              </div>

              <span className="source-count">
                {sourceBlocks.length} sections
              </span>
            </div>

            <p className="prepared-description">
              NoticeNudge keeps these source sections visible so students can
              verify important results themselves.
            </p>

            <div className="source-list">
              {sourceBlocks.map((block) => (
                <article className="source-card" key={block.id}>
                  <p>{block.label}</p>
                  <blockquote>{block.text}</blockquote>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="site-footer">
        NoticeNudge provides guidance only. Verify important details with the
        official notice and your college office.
      </footer>
    </div>
  );
}