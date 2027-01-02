use crate::models::{AppSettings, ReminderList, ReminderTask, StoreData};
use serde::Deserialize;
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreChanges {
    pub revision: u64,
    tasks: Vec<ReminderTask>,
    lists: Vec<ReminderList>,
    delete_tasks: Vec<String>,
    delete_lists: Vec<String>,
    settings: Option<AppSettings>,
}

impl StoreChanges {
    // The caller holds the store lock for this check and the entire disk commit.
    pub fn apply(self, current: &StoreData) -> Result<Option<StoreData>, String> {
        if current.revision != self.revision {
            return Ok(None);
        }
        let mut next = current.clone();
        let removed_tasks: HashSet<_> = self.delete_tasks.into_iter().collect();
        let removed_lists: HashSet<_> = self.delete_lists.into_iter().collect();
        next.tasks.retain(|task| !removed_tasks.contains(&task.id));
        next.lists.retain(|list| !removed_lists.contains(&list.id));
        for list in self.lists {
            if let Some(old) = next.lists.iter_mut().find(|l| l.id == list.id) {
                *old = list;
            } else {
                next.lists.push(list);
            }
        }
        let mut indexes: std::collections::HashMap<_, _> = next
            .tasks
            .iter()
            .enumerate()
            .map(|(i, task)| (task.id.clone(), i))
            .collect();
        for mut task in self.tasks {
            if let Some(i) = indexes.get(&task.id) {
                crate::advance::normalize(&mut task, Some(&next.tasks[*i]));
                next.tasks[*i] = task;
            } else {
                crate::advance::normalize(&mut task, None);
                indexes.insert(task.id.clone(), next.tasks.len());
                next.tasks.push(task);
            }
        }
        let valid_lists: HashSet<_> = next.lists.iter().map(|l| &l.id).collect();
        if valid_lists.is_empty() || next.tasks.iter().any(|t| !valid_lists.contains(&t.list_id)) {
            return Err("目标清单已删除，请重新选择清单".into());
        }
        if let Some(settings) = self.settings {
            next.settings = settings;
        }
        Ok(Some(next))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn patch(revision: u64) -> StoreChanges {
        serde_json::from_value(json!({
            "revision": revision, "tasks": [], "lists": [], "deleteTasks": [], "deleteLists": []
        }))
        .unwrap()
    }

    #[test]
    fn stale_edits_require_rebase_and_cannot_overwrite_quick_add() {
        let store = StoreData {
            revision: 2,
            ..Default::default()
        };
        let mut stale = patch(1);
        stale.delete_tasks.push(store.tasks[0].id.clone());
        assert!(stale.apply(&store).unwrap().is_none());
        let mut valid = patch(2);
        let mut task = store.tasks[1].clone();
        task.title = "编辑".into();
        valid.tasks.push(task);
        let updated = valid.apply(&store).unwrap().unwrap();
        assert_eq!(updated.tasks.len(), store.tasks.len());
        assert_eq!(updated.tasks[0].id, store.tasks[0].id);
        assert_eq!(updated.tasks[1].title, "编辑");
    }

    #[test]
    fn legacy_store_loads_without_new_fields() {
        let mut old = serde_json::to_value(StoreData::default()).unwrap();
        old.as_object_mut().unwrap().remove("revision");
        for t in old["tasks"].as_array_mut().unwrap() {
            for key in [
                "repeat",
                "steps",
                "repeatDay",
                "snoozeUntil",
                "focusDate",
                "advanceMinutes",
                "advanceSent",
            ] {
                t.as_object_mut().unwrap().remove(key);
            }
        }
        let parsed: StoreData = serde_json::from_value(old).unwrap();
        assert_eq!(parsed.revision, 0);
        assert!(parsed.tasks[0].steps.is_empty());
        assert!(parsed.tasks[0].advance_minutes.is_empty());
        assert!(parsed.tasks[0].advance_sent.is_empty());
    }
}
