use crate::models::{AppSettings, LedgerEntry, ReminderList, ReminderTask, StoreData, Subscription};
use serde::Deserialize;
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreChanges {
    pub revision: u64,
    tasks: Vec<ReminderTask>,
    lists: Vec<ReminderList>,
    #[serde(default)]
    subscriptions: Vec<Subscription>,
    #[serde(default)]
    ledger: Vec<LedgerEntry>,
    delete_tasks: Vec<String>,
    delete_lists: Vec<String>,
    #[serde(default)]
    delete_subscriptions: Vec<String>,
    #[serde(default)]
    delete_ledger: Vec<String>,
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
        let removed_subscriptions: HashSet<_> = self.delete_subscriptions.into_iter().collect();
        let removed_ledger: HashSet<_> = self.delete_ledger.into_iter().collect();
        next.tasks.retain(|task| !removed_tasks.contains(&task.id));
        next.lists.retain(|list| !removed_lists.contains(&list.id));
        next.subscriptions
            .retain(|sub| !removed_subscriptions.contains(&sub.id));
        next.ledger
            .retain(|entry| !removed_ledger.contains(&entry.id));
        for list in self.lists {
            if let Some(old) = next.lists.iter_mut().find(|l| l.id == list.id) {
                *old = list;
            } else {
                next.lists.push(list);
            }
        }
        for sub in self.subscriptions {
            if !sub.price.is_finite() || sub.price < 0.0 {
                return Err("订阅价格无效".into());
            }
            if !sub.total_spent.is_finite() || sub.total_spent < 0.0 {
                return Err("累计已支出金额无效".into());
            }
            if let Some(old) = next.subscriptions.iter_mut().find(|s| s.id == sub.id) {
                *old = sub;
            } else {
                next.subscriptions.push(sub);
            }
        }
        for entry in self.ledger {
            if !entry.amount.is_finite() || entry.amount < 0.0 {
                return Err("记账金额无效".into());
            }
            if let Some(old) = next.ledger.iter_mut().find(|e| e.id == entry.id) {
                *old = entry;
            } else {
                next.ledger.push(entry);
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
            if settings
                .exchange_rates
                .values()
                .any(|rate| !rate.is_finite() || *rate <= 0.0)
            {
                return Err("汇率必须为正数".into());
            }
            if let Some(budget) = settings.monthly_budget {
                if !budget.is_finite() || budget < 0.0 {
                    return Err("月度预算不能为负数".into());
                }
            }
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
        old.as_object_mut().unwrap().remove("subscriptions");
        old.as_object_mut().unwrap().remove("ledger");
        old["settings"]
            .as_object_mut()
            .unwrap()
            .remove("exchangeRates");
        old["settings"]
            .as_object_mut()
            .unwrap()
            .remove("monthlyBudget");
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
        assert!(parsed.subscriptions.is_empty());
        assert!(parsed.ledger.is_empty());
        assert!(parsed.settings.exchange_rates.is_empty());
        assert!(parsed.settings.exchange_rates_updated_at.is_none());
        assert!(parsed.settings.monthly_budget.is_none());
    }

    #[test]
    fn subscription_changes_apply_and_validate_price_and_rates() {
        let store = StoreData {
            revision: 3,
            ..Default::default()
        };
        let add: StoreChanges = serde_json::from_value(json!({
            "revision": 3,
            "tasks": [],
            "lists": [],
            "subscriptions": [{
                "id": "sub-1",
                "name": "ChatGPT Plus",
                "price": 20.0,
                "currency": "USD",
                "cycle": "monthly",
                "nextBillingDate": "2027-01-15",
                "billingAnchorDay": 15,
                "category": "ai",
                "color": "#10A37F",
                "autoRenew": true,
                "remindDaysBefore": 3,
                "status": "active",
                "totalSpent": 60.0,
                "billingCount": 3,
                "notes": "",
                "createdAt": 123456
            }],
            "deleteTasks": [],
            "deleteLists": [],
            "deleteSubscriptions": []
        }))
        .unwrap();
        let after_add = add.apply(&store).unwrap().unwrap();
        assert_eq!(after_add.subscriptions.len(), 1);
        assert_eq!(after_add.subscriptions[0].name, "ChatGPT Plus");
        assert_eq!(after_add.subscriptions[0].total_spent, 60.0);
        assert_eq!(after_add.subscriptions[0].billing_count, 3);

        let invalid_spent: StoreChanges = serde_json::from_value(json!({
            "revision": 3,
            "tasks": [],
            "lists": [],
            "subscriptions": [{
                "id": "sub-bad-spent",
                "name": "BadSpent",
                "price": 10.0,
                "totalSpent": -5.0,
                "currency": "CNY",
                "cycle": "monthly",
                "nextBillingDate": "2027-01-15",
                "category": "other",
                "color": "#71717A",
                "createdAt": 1
            }],
            "deleteTasks": [],
            "deleteLists": []
        }))
        .unwrap();
        assert!(invalid_spent.apply(&store).is_err());

        let invalid_price: StoreChanges = serde_json::from_value(json!({
            "revision": 3,
            "tasks": [],
            "lists": [],
            "subscriptions": [{
                "id": "sub-bad",
                "name": "Bad",
                "price": -1.0,
                "currency": "CNY",
                "cycle": "monthly",
                "nextBillingDate": "2027-01-15",
                "category": "other",
                "color": "#71717A",
                "createdAt": 1
            }],
            "deleteTasks": [],
            "deleteLists": []
        }))
        .unwrap();
        assert!(invalid_price.apply(&store).is_err());

        let del: StoreChanges = serde_json::from_value(json!({
            "revision": 3,
            "tasks": [],
            "lists": [],
            "deleteTasks": [],
            "deleteLists": [],
            "deleteSubscriptions": ["sub-1"]
        }))
        .unwrap();
        let after_del = del.apply(&after_add).unwrap().unwrap();
        assert!(after_del.subscriptions.is_empty());
    }

    #[test]
    fn ledger_changes_apply_and_validate_amount() {
        let store = StoreData {
            revision: 4,
            ..Default::default()
        };
        let add: StoreChanges = serde_json::from_value(json!({
            "revision": 4,
            "tasks": [],
            "lists": [],
            "ledger": [{
                "id": "l-1",
                "type": "expense",
                "amount": 35.5,
                "currency": "CNY",
                "category": "food",
                "title": "午饭",
                "date": "2027-01-03",
                "notes": "",
                "createdAt": 999
            }],
            "deleteTasks": [],
            "deleteLists": []
        }))
        .unwrap();
        let after_add = add.apply(&store).unwrap().unwrap();
        assert_eq!(after_add.ledger.len(), 1);
        assert_eq!(after_add.ledger[0].title, "午饭");
        assert_eq!(after_add.ledger[0].amount, 35.5);

        let bad_amount: StoreChanges = serde_json::from_value(json!({
            "revision": 4,
            "tasks": [],
            "lists": [],
            "ledger": [{
                "id": "l-bad",
                "type": "expense",
                "amount": -10.0,
                "currency": "CNY",
                "category": "food",
                "title": "无效",
                "date": "2027-01-03",
                "createdAt": 1
            }],
            "deleteTasks": [],
            "deleteLists": []
        }))
        .unwrap();
        assert!(bad_amount.apply(&store).is_err());

        let del: StoreChanges = serde_json::from_value(json!({
            "revision": 4,
            "tasks": [],
            "lists": [],
            "deleteTasks": [],
            "deleteLists": [],
            "deleteLedger": ["l-1"]
        }))
        .unwrap();
        let after_del = del.apply(&after_add).unwrap().unwrap();
        assert!(after_del.ledger.is_empty());
    }
}
