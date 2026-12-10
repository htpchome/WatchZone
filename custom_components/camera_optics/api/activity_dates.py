"""Civil-date validation shared by review and event query boundaries."""

from datetime import date, datetime, timedelta
from datetime import time as datetime_time
from zoneinfo import ZoneInfo


def activity_day_bounds(value: str, timezone: str) -> tuple[float, float]:
    """Return DST-safe bounds for one civil activity day."""
    selected = date.fromisoformat(value)
    if selected.isoformat() != value:
        raise ValueError
    zone = ZoneInfo(timezone)
    return (
        datetime.combine(selected, datetime_time.min, zone).timestamp(),
        datetime.combine(
            selected + timedelta(days=1), datetime_time.min, zone
        ).timestamp(),
    )
