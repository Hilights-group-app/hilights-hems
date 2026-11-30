-- Run once after led-report-panel-summary.sql. Safe to run again.
-- Changes ONLY the photo-count validation in the installed save function.
-- No report, stock, photo, repair, history, permission or ownership rows are changed.
do $migration$
declare
  target regprocedure := pg_catalog.to_regprocedure('public.hems_save_led_panel_summary(uuid,integer,jsonb,text,text[],integer,uuid)');
  definition text;
  old_guard text := $old$if length(note_value)>4000 or cardinality(photos)>3 or coalesce(array_ndims(photos),1)>1 then raise exception 'Use a note up to 4000 characters and at most 3 photos.'; end if;$old$;
  new_guard text := $new$if length(note_value)>4000 or cardinality(photos)>24 or coalesce(array_ndims(photos),1)>1 then raise exception 'Use a note up to 4000 characters and at most 24 photos.'; end if;$new$;
  old_matches integer;
  new_matches integer;
begin
  if target is null then
    raise exception 'Install led-report-panel-summary.sql first. No changes were made.';
  end if;
  select pg_catalog.pg_get_functiondef(target) into definition;
  old_matches := (length(definition)-length(replace(definition,old_guard,'')))/length(old_guard);
  new_matches := (length(definition)-length(replace(definition,new_guard,'')))/length(new_guard);
  if old_matches=1 and new_matches=0 then
    execute replace(definition,old_guard,new_guard);
  elsif old_matches=0 and new_matches=1 then
    null; -- Already updated: do not rewrite the function or its settings.
  else
    raise exception 'Live LED report photo validation has changed. Stop and export hems_save_led_panel_summary before applying this update. No changes were made.';
  end if;
end;
$migration$;
