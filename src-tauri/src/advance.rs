use crate::models::ReminderTask;
use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, NaiveTime};

const OFFSETS: [u32; 7] = [10, 30, 60, 180, 1440, 4320, 10080];

pub fn deadline(task: &ReminderTask) -> Option<NaiveDateTime> {
    let date = NaiveDate::parse_from_str(task.due_date.as_deref()?, "%Y-%m-%d").ok()?;
    let time = NaiveTime::parse_from_str(task.due_time.as_deref()?, "%H:%M").ok()?;
    Some(date.and_time(time))
}

// Delivery receipts belong to the backend. A delayed UI edit must not erase
// them, and a generated occurrence must not inherit the previous one's receipts.
pub fn normalize(task: &mut ReminderTask, previous: Option<&ReminderTask>) {
    if deadline(task).is_none() {
        task.advance_minutes.clear();
        task.advance_sent.clear();
        return;
    }
    task.advance_minutes.retain(|m| OFFSETS.contains(m));
    task.advance_minutes.sort_unstable();
    task.advance_minutes.dedup();
    task.advance_sent = previous
        .filter(|old| old.due_date == task.due_date && old.due_time == task.due_time)
        .map(|old| old.advance_sent.clone())
        .unwrap_or_default();
}

pub fn pending(task: &ReminderTask, now: DateTime<Local>) -> Option<u32> {
    if task.completed
        || task.notified
        || task.snooze_until.is_some()
        || task.advance_minutes.is_empty()
    {
        return None;
    }
    let due = deadline(task)?.and_local_timezone(Local).earliest()?;
    if due <= now {
        return None;
    }
    // A minute gives the 15-second poller time to retry a failed notification.
    // Skip missed windows after waking up or creating a task close to its deadline.
    task.advance_minutes.iter().copied().find(|minutes| {
        if !OFFSETS.contains(minutes) || task.advance_sent.contains(minutes) {
            return false;
        }
        let at = due.timestamp_millis() - i64::from(*minutes) * 60_000;
        task.created_at <= at && (0..60_000).contains(&(now.timestamp_millis() - at))
    })
}

pub fn message(minutes: u32, title: &str) -> String {
    let duration = if minutes % 1440 == 0 {
        format!("{} 天", minutes / 1440)
    } else if minutes % 60 == 0 {
        format!("{} 小时", minutes / 60)
    } else {
        format!("{minutes} 分钟")
    };
    format!("距截止还有 {duration} · {title}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::StoreData;
    use chrono::{Duration, TimeZone};

    fn example() -> (ReminderTask, DateTime<Local>) {
        let due = Local
            .with_ymd_and_hms(2027, 1, 5, 15, 0, 0)
            .earliest()
            .unwrap();
        let mut task = StoreData::default().tasks.remove(0);
        task.due_date = Some("2027-01-05".into());
        task.due_time = Some("15:00".into());
        task.created_at = (due - Duration::days(10)).timestamp_millis();
        task.advance_minutes = vec![10, 30, 60, 180, 1440, 4320, 10080];
        (task, due)
    }

    #[test]
    fn only_the_current_advance_point_is_eligible() {
        let (mut task, due) = example();
        for minutes in OFFSETS.into_iter().rev() {
            let at = due - Duration::minutes(i64::from(minutes));
            assert_eq!(pending(&task, at - Duration::milliseconds(1)), None);
            assert_eq!(pending(&task, at), Some(minutes));
            assert_eq!(pending(&task, at + Duration::seconds(59)), Some(minutes));
            assert_eq!(pending(&task, at + Duration::minutes(1)), None);
            task.advance_sent.push(minutes);
            assert_eq!(pending(&task, at), None);
        }
        assert!(!task.notified);
        assert_eq!(pending(&task, due), None);
    }

    #[test]
    fn no_backfill_for_new_tasks_or_completed_snoozed_and_untimed_tasks() {
        let (mut task, due) = example();
        let at = due - Duration::minutes(10);
        task.created_at = at.timestamp_millis() + 1;
        assert_eq!(pending(&task, at + Duration::seconds(15)), None);
        task.created_at = at.timestamp_millis();
        task.completed = true;
        assert_eq!(pending(&task, at), None);
        task.completed = false;
        task.snooze_until = Some(at.timestamp_millis());
        assert_eq!(pending(&task, at), None);
        task.snooze_until = None;
        task.due_time = None;
        normalize(&mut task, None);
        assert!(task.advance_minutes.is_empty());
        assert_eq!(pending(&task, at), None);
    }

    #[test]
    fn reschedule_and_new_occurrences_reset_history_but_ordinary_edits_keep_it() {
        let (mut old, _) = example();
        old.advance_sent = vec![60];
        let mut task = old.clone();
        task.advance_sent.clear();
        task.advance_minutes = vec![60, 0, 60, 10, 70];
        normalize(&mut task, Some(&old));
        assert_eq!(task.advance_minutes, vec![10, 60]);
        assert_eq!(task.advance_sent, vec![60]);
        task.due_time = Some("15:30".into());
        normalize(&mut task, Some(&old));
        assert!(task.advance_sent.is_empty());
        let mut occurrence = old.clone();
        normalize(&mut occurrence, None);
        assert!(occurrence.advance_sent.is_empty());
        assert_eq!(message(60, "汇报"), "距截止还有 1 小时 · 汇报");
    }
}
