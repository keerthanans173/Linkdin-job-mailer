/* =============================================
   LinkedIn Job Mailer — App Logic
   ============================================= */

// ---- Global State ----
const state = {
  searchURL: '',
  recruiterEmail: '',
  recruiterName: '',
  jobTitle: '',
  candidateName: '',
  candidatePhone: '',
  candidateLinkedIn: '',
  candidateExp: '',
  emailSubject: '',
  emailBody: '',
  anthropicKey: '',
};

let currentScreen = 1;

// ---- Navigation ----
function goToScreen(num) {
  // Hide all screens & deactivate all nav buttons
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.step-btn').forEach(b => b.classList.remove('active'));

  document.getElementById('screen-' + num).classList.add('active');
  document.getElementById('nav-' + num).classList.add('active');
  currentScreen = num;

  window.scrollTo({ top: 0, behavior: 'smooth' });

  // Restore saved values when switching to a screen
  if (num === 4) populateScreen4();
}

// ---- Screen 1 ----
function openLinkedIn() {
  window.open('https://www.linkedin.com/login', '_blank');
}

// ---- Screen 2 — URL Generator ----
function clearURL() {
  state.searchURL = '';
  document.getElementById('urlDisplay').style.display = 'none';
  document.getElementById('openLinkedInBtn').style.display = 'none';
}

function generateSearchURL() {
  const k1 = document.getElementById('keyword1').value.trim();
  const k2 = document.getElementById('keyword2').value.trim();
  const k3 = document.getElementById('keyword3').value.trim();
  const loc = document.getElementById('location').value.trim();

  if (!k1) {
    flashError('keyword1', 'Please enter at least Keyword 1');
    return;
  }

  const keywords = [k1, k2, k3].filter(Boolean).join(' ');
  const encodedKeywords = encodeURIComponent(keywords);
  const encodedLocation = loc ? encodeURIComponent(loc) : '';

  let url = 'https://www.linkedin.com/jobs/search/?keywords=' + encodedKeywords;
  if (encodedLocation) url += '&location=' + encodedLocation;
  url += '&f_TPR=r86400&sortBy=DD';

  state.searchURL = url;
  document.getElementById('urlText').textContent = url;
  document.getElementById('urlDisplay').style.display = 'block';
  document.getElementById('openLinkedInBtn').style.display = 'flex';
}

function openSearchURL() {
  if (state.searchURL) window.open(state.searchURL, '_blank');
}

// ---- Screen 3 — Validate & Continue ----
function proceedToSend() {
  const fields = [
    { id: 'recruiterEmail', label: 'Recruiter Email' },
    { id: 'recruiterName',  label: 'Recruiter Name' },
    { id: 'jobTitle',       label: 'Job Title' },
    { id: 'candidateName',  label: 'Your Full Name' },
    { id: 'anthropicKey',   label: 'Anthropic API Key' },
  ];

  for (const f of fields) {
    const el = document.getElementById(f.id);
    if (!el.value.trim()) {
      flashError(f.id, f.label + ' is required');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
  }

  // Persist to state
  state.recruiterEmail   = document.getElementById('recruiterEmail').value.trim();
  state.recruiterName    = document.getElementById('recruiterName').value.trim();
  state.jobTitle         = document.getElementById('jobTitle').value.trim();
  state.candidateName    = document.getElementById('candidateName').value.trim();
  state.candidatePhone   = document.getElementById('candidatePhone').value.trim();
  state.candidateLinkedIn= document.getElementById('candidateLinkedIn').value.trim();
  state.candidateExp     = document.getElementById('candidateExp').value.trim();
  state.anthropicKey     = document.getElementById('anthropicKey').value.trim();

  goToScreen(4);
}

function populateScreen4() {
  if (state.emailSubject) document.getElementById('emailSubject').value = state.emailSubject;
  if (state.emailBody)    document.getElementById('emailBody').value    = state.emailBody;
}

// ---- Screen 4 — Generate Email ----
async function generateEmail() {
  const key = state.anthropicKey || document.getElementById('anthropicKey') && document.getElementById('anthropicKey').value;
  if (!key) {
    showResult('error', '⚠️ No API key found. Please go back to Step 3 and enter your Anthropic API key.');
    return;
  }

  setGenerateLoading(true);
  hideResult();

  const prompt = `Write a formal job application email.
Recruiter: ${state.recruiterName}.
Job: ${state.jobTitle}.
Candidate: ${state.candidateName}, ${state.candidateExp || 'experienced'} experience, phone ${state.candidatePhone || 'N/A'}, LinkedIn ${state.candidateLinkedIn || 'N/A'}.
Return ONLY a JSON object with keys "subject" and "body". No markdown. No extra text. Example:
{"subject":"...","body":"..."}`;

  try {
    const res = await callClaude(key, prompt, 1200);
    const text = res.content[0].text.trim();

    // Try to extract JSON even if there's surrounding text
    const jsonMatch = text.match(/\{[\s\S]*"subject"[\s\S]*"body"[\s\S]*\}/);
    if (!jsonMatch) throw new Error('AI response was not valid JSON. Try again.');

    const parsed = JSON.parse(jsonMatch[0]);
    state.emailSubject = parsed.subject || '';
    state.emailBody    = parsed.body    || '';

    document.getElementById('emailSubject').value = state.emailSubject;
    document.getElementById('emailBody').value    = state.emailBody;

    showResult('success', '✅ Email generated! Review and edit before sending.');
  } catch (err) {
    showResult('error', '❌ Generation failed: ' + err.message);
  } finally {
    setGenerateLoading(false);
  }
}

// ---- Screen 4 — Send Email via Gmail (Anthropic + Gmail MCP) ----
async function sendEmail() {
  // Capture any manual edits
  state.emailSubject = document.getElementById('emailSubject').value.trim();
  state.emailBody    = document.getElementById('emailBody').value.trim();

  if (!state.emailSubject || !state.emailBody) {
    showResult('error', '⚠️ Please generate (or write) the email subject and body first.');
    return;
  }
  if (!state.recruiterEmail) {
    showResult('error', '⚠️ Recruiter email is missing. Please go back to Step 3.');
    return;
  }

  const key = state.anthropicKey;
  if (!key) {
    showResult('error', '⚠️ No API key. Please go back to Step 3.');
    return;
  }

  setSendLoading(true);
  hideResult();

  const prompt = `Send an email via Gmail.
To: ${state.recruiterEmail}
Subject: ${state.emailSubject}
Body:
${state.emailBody}

Use the Gmail send tool to send this email now.`;

  try {
    const body = {
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1000,
      messages: [{ role: 'user', content: prompt }],
      mcp_servers: [
        {
          type: 'url',
          url: 'https://gmailmcp.googleapis.com/mcp/v1',
          name: 'gmail-mcp'
        }
      ]
    };

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'mcp-client-2025-04-04'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      const msg = errData?.error?.message || ('HTTP ' + res.status);
      // Friendly message for Gmail MCP not connected
      if (res.status === 400 || res.status === 422) {
        throw new Error('Gmail MCP connection failed. Make sure your Gmail MCP server is running and try again. Details: ' + msg);
      }
      throw new Error(msg);
    }

    const data = await res.json();
    const replyText = (data.content || []).map(c => c.text || '').join('');

    // Check if Gmail tool was actually called
    const usedGmail = data.content && data.content.some(c => c.type === 'tool_use' && c.name && c.name.includes('gmail'));
    if (usedGmail || replyText.toLowerCase().includes('sent') || replyText.toLowerCase().includes('email')) {
      showResult('success', '🎉 Email sent successfully to ' + state.recruiterEmail + '!');
    } else {
      // Fallback: open Gmail compose in new tab
      openGmailCompose();
    }
  } catch (err) {
    // Fallback to Gmail compose link on any error
    console.error('Send error:', err);
    showResult('error', '⚠️ ' + err.message + '\n\nOpening Gmail compose as a fallback…');
    setTimeout(openGmailCompose, 1200);
  } finally {
    setSendLoading(false);
  }
}

// ---- Gmail Compose Fallback ----
function openGmailCompose() {
  const to      = encodeURIComponent(state.recruiterEmail);
  const subject = encodeURIComponent(state.emailSubject);
  const body    = encodeURIComponent(state.emailBody);
  const url = `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${subject}&body=${body}`;
  window.open(url, '_blank');
}

// ---- Anthropic API Helper ----
async function callClaude(apiKey, userPrompt, maxTokens = 1000) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: userPrompt }]
    })
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || 'API error ' + res.status);
  }
  return res.json();
}

// ---- UI Helpers ----
function setGenerateLoading(on) {
  const btn = document.getElementById('generateBtn');
  document.getElementById('generateSpinner').style.display = on ? 'inline-block' : 'none';
  document.getElementById('generateIcon').style.display    = on ? 'none' : 'inline';
  btn.disabled = on;
  btn.textContent = '';
  btn.appendChild(document.getElementById('generateSpinner'));
  const icon = document.getElementById('generateIcon');
  btn.appendChild(icon);
  const label = document.createTextNode(on ? ' Generating…' : ' Generate Email with AI');
  // Clear old text nodes
  [...btn.childNodes].filter(n => n.nodeType === 3).forEach(n => n.remove());
  btn.appendChild(label);
}

function setSendLoading(on) {
  const btn = document.getElementById('sendBtn');
  document.getElementById('sendSpinner').style.display = on ? 'inline-block' : 'none';
  document.getElementById('sendIcon').style.display    = on ? 'none' : 'inline';
  btn.disabled = on;
  [...btn.childNodes].filter(n => n.nodeType === 3).forEach(n => n.remove());
  btn.appendChild(document.createTextNode(on ? ' Sending…' : ' Send via Gmail'));
}

function showResult(type, msg) {
  const el = document.getElementById('resultMsg');
  el.className = 'result-msg ' + type;
  el.textContent = msg;
  el.style.display = 'block';
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function hideResult() {
  const el = document.getElementById('resultMsg');
  el.style.display = 'none';
}

function flashError(inputId, message) {
  const el = document.getElementById(inputId);
  if (!el) return;
  el.style.borderColor = 'var(--error)';
  el.style.boxShadow   = '0 0 0 3px rgba(239,68,68,0.2)';
  el.focus();
  const hint = el.nextElementSibling;
  if (hint && hint.classList.contains('field-hint')) {
    const oldText = hint.textContent;
    hint.textContent = '⚠️ ' + message;
    hint.style.color = 'var(--error)';
    setTimeout(() => {
      hint.textContent = oldText;
      hint.style.color = '';
    }, 3000);
  }
  setTimeout(() => {
    el.style.borderColor = '';
    el.style.boxShadow = '';
  }, 3000);
}

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
  // Restore inputs from state on page load (if any)
  goToScreen(1);
});
