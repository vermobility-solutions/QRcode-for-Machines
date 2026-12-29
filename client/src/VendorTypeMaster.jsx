import { useEffect, useState } from 'react';
import { Alert, Box, Button, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';
import { request } from './api.js';

const parentId = item => String(item.parent?._id || item.parent || '');

export default function VendorTypeMaster() {
  const [items, setItems] = useState([]);
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const categories = items.filter(item => !parentId(item));

  const load = () => request('/sales/vendor-types').then(data => setItems(data.items));
  useEffect(() => { load().catch(e => setError(e.message)); }, []);

  function reset() {
    setName('');
    setParent('');
    setEditing(null);
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await request(editing ? '/sales/vendor-types/' + editing._id : '/sales/vendor-types', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({ name, parent: parent || null, active: editing?.active })
      });
      reset();
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item) {
    setError('');
    try {
      await request('/sales/vendor-types/' + item._id, {
        method: 'PATCH',
        body: JSON.stringify({ name: item.name, parent: parentId(item) || null, active: !item.active })
      });
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  function edit(item) {
    setEditing(item);
    setName(item.name);
    setParent(parentId(item));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const query = search.toLowerCase();
  const visibleCategories = categories.filter(category => {
    const children = items.filter(item => parentId(item) === category._id);
    return category.name.toLowerCase().includes(query) || children.some(item => item.name.toLowerCase().includes(query));
  });

  return <Box sx={{ maxWidth: 980, mx: 'auto' }}>
    <Typography variant="overline" color="primary" sx={{ letterSpacing: 2 }}>MASTER DATA</Typography>
    <Typography variant="h4" fontWeight={800}>Vendor Categories</Typography>
    <Typography color="text.secondary" sx={{ mt: .5, mb: 3 }}>Organize vendor categories and their subcategories for your team.</Typography>
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    <Paper component="form" onSubmit={save} sx={{ p: { xs: 2, sm: 3 }, mb: 2, borderRadius: 3 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
        <TextField label={editing ? 'Edit vendor category or subcategory' : 'Add vendor category or subcategory'} value={name} onChange={e => setName(e.target.value)} required fullWidth />
        <TextField select label="Parent vendor category" value={parent} onChange={e => setParent(e.target.value)} fullWidth>
          <MenuItem value="">None — create a category</MenuItem>
          {categories.map(category => <MenuItem key={category._id} value={category._id}>{category.name}</MenuItem>)}
        </TextField>
        <Button type="submit" variant="contained" disabled={busy} sx={{ minWidth: 110, height: 40, minHeight: 40 }}>{editing ? 'Save' : 'Add'}</Button>
        {editing && <Button type="button" disabled={busy} onClick={reset}>Cancel</Button>}
      </Stack>
    </Paper>
    <Box sx={{ px: { xs: 2, sm: 3 }, mb: 2 }}>
      <TextField label="Search vendor categories" value={search} onChange={e => setSearch(e.target.value)} fullWidth />
    </Box>
    <Stack spacing={1.5}>
      {visibleCategories.map(category => {
        const children = items.filter(item => parentId(item) === category._id && item.name.toLowerCase().includes(query));
        return <Paper key={category._id} sx={{ p: 2, borderRadius: 2 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={1}>
            <Box>
              <Typography fontWeight={700}>{category.name}</Typography>
              <Typography variant="caption" color={category.active ? 'success.main' : 'text.secondary'}>{category.active ? 'Active category' : 'Inactive category'}</Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <Button size="small" onClick={() => { reset(); setParent(category._id); }}>Add subcategory</Button>
              <Button size="small" onClick={() => edit(category)}>Edit</Button>
              <Button size="small" color={category.active ? 'warning' : 'success'} onClick={() => toggle(category)}>{category.active ? 'Deactivate' : 'Activate'}</Button>
            </Stack>
          </Stack>
          {(children.length > 0 || query) && <Stack spacing={.5} sx={{ mt: 1.5, pl: { sm: 2 }, borderLeft: { sm: 1 }, borderColor: 'divider' }}>
            {children.map(item => <Stack key={item._id} direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={1}>
              <Box>
                <Typography>{item.name}</Typography>
                <Typography variant="caption" color={item.active ? 'success.main' : 'text.secondary'}>{item.active ? 'Active subcategory' : 'Inactive subcategory'}</Typography>
              </Box>
              <Stack direction="row" spacing={1}>
                <Button size="small" onClick={() => edit(item)}>Edit</Button>
                <Button size="small" color={item.active ? 'warning' : 'success'} onClick={() => toggle(item)}>{item.active ? 'Deactivate' : 'Activate'}</Button>
              </Stack>
            </Stack>)}
          </Stack>}
        </Paper>;
      })}
      {!visibleCategories.length && <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 2 }}><Typography color="text.secondary">No vendor categories found.</Typography></Paper>}
    </Stack>
  </Box>;
}
