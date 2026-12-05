-- pi-name-tabs.lua — canonical copy lives here, symlinked from
-- ~/.config/rex/pi-name-tabs.lua so it is backed up with ~/.agents.
--
-- Name each Rex window/tab from the pi agent's reported session name.
-- pi reports its session display name as the `msg` field of the
-- Program Status Protocol (OSC 7501) while a run is working or done.
-- Rex raises "terminal.program_status_changed" with that record, so we
-- copy the msg onto the window label.
--
-- Run persistently with:  rex do --all ~/.config/rex/pi-name-tabs.lua

local function window_for_block(view, block_id)
  for _, win in ipairs(view.windows) do
    local function walk(node)
      if not node then return false end
      if node.block_id == block_id then return true end
      if node.split then return walk(node.before) or walk(node.after) end
      return false
    end
    for _, layer in ipairs(win.layers or {}) do
      for _, blk in ipairs(layer.blocks or {}) do
        if blk.block_id == block_id then return win.window_id end
      end
      if walk(layer.layout) then return win.window_id end
    end
  end
end

rex.on("terminal.program_status_changed", function(ctx, ev)
  local rec = ev.record or {}
  if rec.app ~= "pi" then return end          -- only pi tabs
  if rec.state ~= "working" and rec.state ~= "done" then return end  -- msg = session name only here
  local name = rec.msg or rec.title
  if not name or name == "" then return end
  local view = rex.session.view{}
  if not view then return end
  local wid = window_for_block(view, ctx.block_id)
  if wid then
    rex.session.set_window_label{ window_id = wid, label = name }
  end
end)
