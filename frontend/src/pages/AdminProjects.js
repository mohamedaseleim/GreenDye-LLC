import { getAccessToken } from '../services/tokenStore';
import React, { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';
import { Container, Typography, Paper, Stack, TextField, Button, Alert, MenuItem, Chip } from '@mui/material';
import { useTranslation } from 'react-i18next';

const BASE = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const cfg = () => ({ headers: { Authorization: `Bearer ${getAccessToken()}` } });
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const message = e => e.response?.data?.message || e.message;

export default function AdminProjects() {
  const { t } = useTranslation();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [milestone, setMilestone] = useState({ title: '', dueDate: '' });
  const [task, setTask] = useState({ title: '', dueDate: '', priority: 'medium' });
  const status = code => t(`workStatus_${code}`, { defaultValue: code });

  const load = () => apiClient.get(`${BASE}/api/consulting-operations/projects`, cfg())
    .then(r => setProjects(r.data.data || []))
    .catch(e => setError(message(e)))
    .finally(() => setLoading(false));
  useEffect(() => { load(); }, []);

  const open = id => {
    setSelected(id);
    apiClient.get(`${BASE}/api/consulting-operations/projects/${id}`, cfg())
      .then(r => setDetail(r.data.data))
      .catch(e => setError(message(e)));
  };
  const addMilestone = async e => {
    e.preventDefault();
    try {
      await apiClient.post(`${BASE}/api/consulting-operations/projects/${selected}/milestones`, milestone, cfg());
      setError('');
      setMilestone({ title: '', dueDate: '' });
      open(selected);
    } catch (err) {
      setError(message(err));
    }
  };
  const addTask = async e => {
    e.preventDefault();
    try {
      await apiClient.post(`${BASE}/api/consulting-operations/projects/${selected}/tasks`, task, cfg());
      setError('');
      setTask({ title: '', dueDate: '', priority: 'medium' });
      open(selected);
    } catch (err) {
      setError(message(err));
    }
  };

  return <Container sx={{ py: 5 }}>
    <Typography variant="h3">{t('consultingProjects')}</Typography>
    {error && <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>}
    {loading && <Typography sx={{ my: 3 }}>{t('loading')}</Typography>}
    {!loading && !error && !projects.length && <Alert severity="info" sx={{ my: 3 }}>{t('noConsultingProjects')}</Alert>}
    <Stack spacing={2} sx={{ my: 3 }}>
      {projects.map(p => <Paper key={p._id} sx={{ p: 3 }}>
        <Typography variant="h6">{p.title}</Typography>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip label={status(p.status)} />
          <Typography>{p.progress || 0}%</Typography>
          <Button onClick={() => open(p._id)}>{t('manageProject')}</Button>
        </Stack>
      </Paper>)}
    </Stack>
    {detail && <>
      <Paper sx={{ p: 3, my: 2 }}>
        <Typography variant="h5">{t('milestones')}</Typography>
        {!detail.milestones.length && <Typography color="text.secondary">{t('noMilestones')}</Typography>}
        {detail.milestones.map(x => <Typography key={x._id}>{x.title} · {status(x.status)}</Typography>)}
        <Stack component="form" onSubmit={addMilestone} direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mt: 2 }}>
          <TextField required label={t('milestoneName')} value={milestone.title} onChange={e => setMilestone({ ...milestone, title: e.target.value })} />
          <TextField type="date" label={t('dueDate')} InputLabelProps={{ shrink: true }} value={milestone.dueDate} onChange={e => setMilestone({ ...milestone, dueDate: e.target.value })} />
          <Button type="submit">{t('addMilestone')}</Button>
        </Stack>
      </Paper>
      <Paper sx={{ p: 3 }}>
        <Typography variant="h5">{t('tasks')}</Typography>
        {!detail.tasks.length && <Typography color="text.secondary">{t('noTasks')}</Typography>}
        {detail.tasks.map(x => <Typography key={x._id}>{x.title} · {status(x.status)}</Typography>)}
        <Stack component="form" onSubmit={addTask} direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mt: 2 }}>
          <TextField required label={t('taskName')} value={task.title} onChange={e => setTask({ ...task, title: e.target.value })} />
          <TextField select label={t('priority')} value={task.priority} onChange={e => setTask({ ...task, priority: e.target.value })}>
            {PRIORITIES.map(x => <MenuItem key={x} value={x}>{t(`priority_${x}`)}</MenuItem>)}
          </TextField>
          <TextField type="date" label={t('dueDate')} InputLabelProps={{ shrink: true }} value={task.dueDate} onChange={e => setTask({ ...task, dueDate: e.target.value })} />
          <Button type="submit">{t('addTask')}</Button>
        </Stack>
      </Paper>
    </>}
  </Container>;
}
