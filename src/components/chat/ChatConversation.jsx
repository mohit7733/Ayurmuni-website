import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCheck, Clock, Download, Loader2, Lock, Paperclip, SendHorizontal, X } from 'lucide-react';
import './chat-conversation.css';
import AdvanceLoad from '../ui/AdvanceLoad';
import { formatMessageTime } from '../../chat/dateFormatter';
import { getChatDisabledReason, shouldSuppressChatError } from '../../chat/chatAccessUtils';
import { dedupeMessages, isTempMessage, normalizeChatRole } from '../../chat/messageUtils';
import { formatDoctorDisplayName } from '../../consult/appointmentUtils';
import { doctorDisplayName, doctorImage, getDoctorId } from '../../consult/doctors';
import { useChat } from '../../hooks/useChat';
import { findRelatedAppointmentIds } from '../../hooks/useChatInbox';
import { requireAuth } from '../../services/guestAuth';
import { chatService } from '../../services/chatService';
import { trackMetaContact } from '../../services/metaPixel';
import { getAppointmentDetail } from '../../services/consultService';
import DoctorPhoto from '../DoctorPhoto';

let globalInputSendLock = false;
const CHAT_META_KEY = 'ayurmuni_chat_meta';

const readChatMeta = (appointmentId, extras) => {
  let stored = {};
  try {
    const all = JSON.parse(sessionStorage.getItem(CHAT_META_KEY) || '{}');
    stored = all?.[appointmentId] || {};
  } catch {
    stored = {};
  }
  return {
    role: extras.role === 'doctor' || stored.role === 'doctor' ? 'doctor' : 'patient',
    doctorName: extras.doctorName || stored.doctorName || 'Doctor',
    patientName: extras.patientName || stored.patientName || 'Patient',
    doctorAvatar: extras.doctorAvatar || stored.doctorAvatar || '',
    patientAvatar: extras.patientAvatar || stored.patientAvatar || '',
    appointmentDate: extras.appointmentDate || stored.appointmentDate || '',
    chatContext: extras.chatContext || stored.chatContext || null,
    doctorId: extras.doctorId || stored.doctorId || '',
    relatedAppointmentIds: extras.relatedAppointmentIds || stored.relatedAppointmentIds || [],
  };
};

const writeChatMeta = (appointmentId, meta) => {
  if (!appointmentId) return;
  try {
    const all = JSON.parse(sessionStorage.getItem(CHAT_META_KEY) || '{}');
    all[appointmentId] = meta;
    sessionStorage.setItem(CHAT_META_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
};

const formatChatDay = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toDateString();
};

export default function ChatConversation({
  appointmentId,
  extras,
  onBack,
  embedded = false,
  onMessagesChange,
}) {
  const [meta, setMeta] = useState(() => readChatMeta(appointmentId, extras || {}));

  const {
    messages,
    isLoading,
    error,
    participantRole,
    peerOnline,
    sendMessage,
    markAsRead,
    chatAccess,
    loadMessages,
    isChatEnabled,
  } = useChat(
    appointmentId,
    meta.role,
    meta.appointmentDate,
    meta.chatContext,
    meta.relatedAppointmentIds,
    meta.doctorId,
  );

  const listRef = useRef(null);
  const fileRef = useRef(null);
  const inputRef = useRef(null);
  const markedReadRef = useRef(new Set());
  const [text, setText] = useState('');
  const [pickedFile, setPickedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [lightbox, setLightbox] = useState('');

  const visibleMessages = useMemo(() => dedupeMessages(messages), [messages]);
  const disabledReason = getChatDisabledReason(chatAccess, meta.appointmentDate, meta.chatContext);
  const visibleError =
    error && !shouldSuppressChatError(error, visibleMessages.length) ? error : null;
  const canInteract = isChatEnabled && !isSending && !globalInputSendLock;
  const hasContent = !!text.trim() || !!pickedFile;
  const headerTitle =
    participantRole === 'doctor'
      ? meta.patientName || 'Patient'
      : formatDoctorDisplayName(meta.doctorName);
  const headerAvatar = participantRole === 'doctor' ? meta.patientAvatar : meta.doctorAvatar;
  const peerLabel = participantRole === 'doctor' ? 'Patient' : 'Doctor';
  const statusLine = peerOnline ? `Online • ${peerLabel}` : peerLabel;

  useEffect(() => {
    setMeta(readChatMeta(appointmentId, extras || {}));
  }, [appointmentId, extras]);

  useEffect(() => {
    writeChatMeta(appointmentId, meta);
  }, [appointmentId, meta]);

  useEffect(() => {
    (async () => {
      if (!(await requireAuth('Please login to open chat'))) return;
      if (!appointmentId) return;
      const res = await getAppointmentDetail(appointmentId);
      if (!res?.success) return;
      const data = res.data || {};
      const doctor = data.doctor || {};
      const appointment = data.appointment || {};
      const patient = appointment.patient || {};
      setMeta((prev) => ({
        ...prev,
        doctorName: doctor.doctor_name || (prev.doctorName !== 'Doctor' ? prev.doctorName : doctorDisplayName(doctor)),
        doctorAvatar: doctor.doctor_image || prev.doctorAvatar || doctorImage(doctor),
        patientName: patient.patient_name || prev.patientName,
        patientAvatar: patient.patient_image || prev.patientAvatar || '',
        appointmentDate: appointment.appointment_date || prev.appointmentDate,
        doctorId: prev.doctorId || getDoctorId(doctor),
        chatContext: {
          call_status: appointment.call_status,
          appointment_status: appointment.appointment_status,
          appointment_date: appointment.appointment_date,
          cancelled_by: appointment.cancelled_by || data.cancelled_by || '',
          follow_up: appointment.follow_up || data.prescription?.follow_up || data.follow_up,
        },
      }));
    })();
  }, [appointmentId]);

  useEffect(() => {
    if (meta.relatedAppointmentIds?.length) return undefined;
    const doctorId = meta.doctorId;
    const doctorName = meta.doctorName;
    if (!doctorId && (!doctorName || doctorName === 'Doctor')) return undefined;
    let cancelled = false;
    (async () => {
      const ids = await findRelatedAppointmentIds({ doctorId, doctorName });
      if (cancelled || ids.length < 2) return;
      setMeta((prev) =>
        prev.relatedAppointmentIds?.length ? prev : { ...prev, relatedAppointmentIds: ids },
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [meta.doctorId, meta.doctorName, meta.relatedAppointmentIds]);

  useEffect(() => {
    if (!isChatEnabled) return;
    const unread = visibleMessages.filter(
      (msg) =>
        normalizeChatRole(msg.sender_role) !== normalizeChatRole(participantRole) &&
        !msg.is_seen &&
        !markedReadRef.current.has(msg.id),
    );
    if (!unread.length) return;
    unread.forEach((m) => markedReadRef.current.add(m.id));
    markAsRead(unread.map((m) => m.id));
  }, [visibleMessages, participantRole, markAsRead, isChatEnabled]);

  useEffect(() => {
    if (isLoading) return;
    onMessagesChange?.(appointmentId, visibleMessages);
  }, [appointmentId, visibleMessages, isLoading, onMessagesChange]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || !visibleMessages.length) return;
    el.scrollTop = el.scrollHeight;
  }, [visibleMessages, isLoading]);

  // App multiline TextInput grows with content (capped by CSS max-height).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [text]);

  // Lightbox: Esc closes (web equivalent of the app's back gesture).
  useEffect(() => {
    if (!lightbox) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setLightbox('');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  const handlePickImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !canInteract) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPickedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const removePicked = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPickedFile(null);
    setPreviewUrl('');
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!canInteract || globalInputSendLock) return;
    if (!trimmed && !pickedFile) return;
    if (!isChatEnabled) return;

    globalInputSendLock = true;
    setIsSending(true);
    const asset = pickedFile;
    const toSend = trimmed;
    setText('');
    removePicked();

    try {
      if (!asset) {
        await sendMessage(toSend);
      } else {
        const url = await chatService.uploadAttachment(asset, asset.name || 'image.jpg');
        await sendMessage(toSend, [
          {
            file_url: url,
            file_type: 'image',
            file_name: asset.name || 'image.jpg',
          },
        ]);
      }
      trackMetaContact({ method: 'chat', contentName: 'doctor_chat' });
    } catch {
      setText(toSend);
      if (asset) {
        setPickedFile(asset);
        setPreviewUrl(URL.createObjectURL(asset));
      }
    } finally {
      globalInputSendLock = false;
      setIsSending(false);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  };

  const onComposerKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  return (
    <div className={`chat-page chat-lux${embedded ? ' is-embedded' : ''}`}>
      <header className="chat-header">
        {onBack ? (
          <button type="button" className="chat-back" onClick={onBack} aria-label="Back">
            <ArrowLeft size={20} strokeWidth={2.2} aria-hidden />
          </button>
        ) : null}
        <div className="chat-avatar-wrap">
          {participantRole !== 'doctor' ? <DoctorPhoto src={headerAvatar} /> : (headerAvatar ? (
            <img
              src={headerAvatar}
              alt=""
              onError={() =>
                setMeta((prev) =>
                  participantRole === 'doctor'
                    ? { ...prev, patientAvatar: '' }
                    : { ...prev, doctorAvatar: '' },
                )
              }
            />
          ) : (
            <span>{String(headerTitle || '?').replace(/^dr\.?\s*/i, '').charAt(0).toUpperCase() || '?'}</span>
          ))}
          {peerOnline ? <i className="on" aria-label="Online" /> : null}
        </div>
        <div>
          <strong>{headerTitle || 'Unknown'}</strong>
          <small>{statusLine}</small>
        </div>
      </header>

      {isLoading && visibleMessages.length === 0 ? (
        <AdvanceLoad variant="list" count={3} label="Loading messages" />
      ) : null}

      <div className="chat-list" ref={listRef}>
        {!isLoading && visibleMessages.length === 0 ? (
          <div className="chat-empty">
            <strong>No messages yet</strong>
            <p>Start a conversation when chat is open, or check back later for history.</p>
          </div>
        ) : (
          visibleMessages.map((item, index) => {
            const prev = index > 0 ? visibleMessages[index - 1] : null;
            const showDate = !prev || formatChatDay(item.created_at) !== formatChatDay(prev.created_at);
            const ownRole = normalizeChatRole(participantRole);
            const itemRole = normalizeChatRole(item.sender_role);
            const isOwn = itemRole === ownRole && !!ownRole;
            const pending = isTempMessage(item);
            const next = visibleMessages[index + 1];
            const groupStart = showDate || normalizeChatRole(prev?.sender_role) !== itemRole;
            const groupEnd =
              !next ||
              normalizeChatRole(next.sender_role) !== itemRole ||
              formatChatDay(next.created_at) !== formatChatDay(item.created_at);
            return (
              <div
                key={`${item.id}-${index}`}
                className={`chat-row ${isOwn ? 'own' : 'other'}${groupStart ? ' g-start' : ''}${groupEnd ? ' g-end' : ''}`}
              >
                {showDate ? (
                  <div className="chat-date">
                    <span>{formatChatDay(item.created_at)}</span>
                  </div>
                ) : null}
                {!isOwn ? (
                  <span className="chat-row-avatar" aria-hidden>
                    {groupEnd ? (
                      (participantRole !== 'doctor' ? <DoctorPhoto src={headerAvatar} /> : (headerAvatar ? (
                        <img src={headerAvatar} alt="" />
                      ) : (
                        String(item.sender_name || headerTitle || '?').charAt(0).toUpperCase()
                      )))
                    ) : null}
                  </span>
                ) : null}
                <article className={`chat-bubble ${isOwn ? 'own' : 'other'}`}>
                  {!isOwn && groupStart ? <em>{item.sender_name || 'Unknown'}</em> : null}
                  <div>
                    {item.text ? <p>{item.text}</p> : null}
                    {(item.attachments || []).map((attachment, idx) =>
                      attachment.file_type === 'image' ? (
                        <button
                          key={`${attachment.file_url}-${idx}`}
                          type="button"
                          className="chat-image-btn"
                          onClick={() => setLightbox(attachment.file_url)}
                        >
                          <img src={attachment.file_url} alt={attachment.file_name || 'Attachment'} />
                        </button>
                      ) : (
                        <a
                          key={`${attachment.file_url}-${idx}`}
                          href={attachment.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="chat-file"
                        >
                          <Download size={14} aria-hidden /> {attachment.file_name || 'Download'}
                        </a>
                      ),
                    )}
                  </div>
                  <small>
                    {formatMessageTime(item.created_at).toUpperCase()}
                    {isOwn ? (
                      <b
                        className={pending ? 'pending' : item.is_seen ? 'seen' : ''}
                        aria-label={pending ? 'Sending' : item.is_seen ? 'Seen' : 'Sent'}
                      >
                        {pending ? (
                          <Clock size={14} strokeWidth={2.2} aria-hidden />
                        ) : (
                          item.is_seen ? (
                            <CheckCheck size={16} strokeWidth={2.4} aria-hidden />
                          ) : (
                            <Check size={15} strokeWidth={2.2} aria-hidden />
                          )
                        )}
                      </b>
                    ) : null}
                  </small>
                </article>
              </div>
            );
          })
        )}
      </div>

      {!isChatEnabled ? (
        <div className="chat-closed" role="status">
          <span className="chat-closed-icon">
            <Lock size={16} strokeWidth={2.3} aria-hidden />
          </span>
          <div>
            <strong>This consultation chat is closed</strong>
            <small>{disabledReason || 'You can still read the conversation history.'}</small>
          </div>
        </div>
      ) : null}

      <div className={`chat-composer${isChatEnabled ? '' : ' is-closed'}`}>
        {previewUrl ? (
          <div className="chat-preview">
            <img src={previewUrl} alt="" />
            <button type="button" onClick={removePicked} disabled={isSending}>
              ×
            </button>
          </div>
        ) : null}
        <div className="chat-input-row">
          <button
            type="button"
            className="chat-attach"
            disabled={!canInteract}
            onClick={() => fileRef.current?.click()}
            aria-label="Attach image"
          >
            <Paperclip size={19} strokeWidth={2.1} aria-hidden />
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={handlePickImage} />
          <textarea
            ref={inputRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onComposerKeyDown}
            placeholder={isChatEnabled ? 'Type a message...' : 'Chat closed — read only'}
            disabled={!canInteract}
            rows={1}
          />
          <button
            type="button"
            className="chat-send"
            disabled={!hasContent || !canInteract}
            onClick={handleSend}
            aria-label="Send message"
          >
            {isSending ? <Loader2 size={18} className="chat-spin" aria-hidden /> : <SendHorizontal size={19} strokeWidth={2.2} aria-hidden />}
          </button>
        </div>
      </div>

      {visibleError ? (
        <div className="chat-error">
          <span>{visibleError}</span>
          <button type="button" onClick={() => loadMessages()}>
            Retry
          </button>
        </div>
      ) : null}

      {lightbox ? (
        <div className="chat-lightbox" role="dialog" aria-modal="true" aria-label="Image preview" onClick={() => setLightbox('')}>
          <img src={lightbox} alt="" />
          <div className="chat-lightbox-actions" onClick={(event) => event.stopPropagation()}>
            {/* App opens attachments with Linking.openURL — same file, new tab / download. */}
            <a href={lightbox} target="_blank" rel="noreferrer" download>
              <Download size={16} aria-hidden /> Open original
            </a>
            <button type="button" onClick={() => setLightbox('')} aria-label="Close image">
              <X size={18} aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
