import { runProcess } from '@jabiz/client'
import { REPORT_PROCESS, type ReportReason } from './ids'

/**
 * Q121b (board ㉓): reports the Sponsor of a quiz, from its page or the video mode (typed by hand after
 * `ReportProcesses.SubmitInput` / `SubmitOutput`; subject `SPONSOR`, no note).
 */
export const reportSponsor = (publicationId: string, reason: ReportReason) =>
  runProcess<{ reportId: string }>(REPORT_PROCESS.submit, { publicationId, reason, subject: 'SPONSOR' })

/** Q82: reports what a sponsor wrote in one of the caller's conversations about the quiz (reason MESSAGE). */
export const reportConversation = (publicationId: string, conversationId: string, note: string) =>
  runProcess<{ reportId: string }>(REPORT_PROCESS.submit, { publicationId, reason: 'MESSAGE', conversationId,
    note: note.trim() || null })
