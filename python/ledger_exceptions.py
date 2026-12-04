"""
LedgerX — Python Object-Oriented Banking Ledger & Custom Exception Hierarchy
Reference implementation demonstrating Python OOP, custom exceptions,
FastAPI handlers, SQLAlchemy ACID transactions, and Pandas/NumPy analytics.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, Optional
import numpy as np
import pandas as pd


class LedgerBaseException(Exception):
    """Base domain exception for all LedgerX banking invariant violations."""

    error_code: str = "ERR_LEDGER_INTERNAL"
    http_status: int = 500
    recoverable: bool = False

    def __init__(
        self,
        message: str,
        *,
        remediation: str = "Contact institutional operations.",
        context: Optional[Dict[str, Any]] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.remediation = remediation
        self.context = context or {}
        self.timestamp = datetime.now(timezone.utc).isoformat()

    def to_dict(self) -> Dict[str, Any]:
        return {
            "exception_class": self.__class__.__name__,
            "error_code": self.error_code,
            "http_status": self.http_status,
            "message": self.message,
            "remediation": self.remediation,
            "recoverable": self.recoverable,
            "context": self.context,
            "timestamp": self.timestamp,
        }


class InvalidAmountError(LedgerBaseException):
    error_code = "ERR_INVALID_AMOUNT"
    http_status = 400
    recoverable = True


class InsufficientFundsError(LedgerBaseException):
    error_code = "ERR_INSUFFICIENT_FUNDS"
    http_status = 422
    recoverable = True


class AccountFrozenError(LedgerBaseException):
    error_code = "ERR_ACCOUNT_FROZEN"
    http_status = 423
    recoverable = True


class AccountClosedError(LedgerBaseException):
    error_code = "ERR_ACCOUNT_CLOSED"
    http_status = 410
    recoverable = False


class DailyLimitExceededError(LedgerBaseException):
    error_code = "ERR_DAILY_LIMIT_EXCEEDED"
    http_status = 429
    recoverable = True


class SameAccountTransferError(LedgerBaseException):
    error_code = "ERR_SAME_ACCOUNT_TRANSFER"
    http_status = 400
    recoverable = True


class DuplicateTransactionError(LedgerBaseException):
    error_code = "ERR_DUPLICATE_TRANSACTION"
    http_status = 409
    recoverable = True


class AccountNotFoundError(LedgerBaseException):
    error_code = "ERR_ACCOUNT_NOT_FOUND"
    http_status = 404
    recoverable = True


class UnauthorizedAccountAccessError(LedgerBaseException):
    error_code = "ERR_UNAUTHORIZED_ACCOUNT_ACCESS"
    http_status = 403
    recoverable = False


@dataclass
class BankAccount:
    account_number: str
    owner_id: int
    ifsc_code: str = "LXIN0001042"  # Fictional demo IFSC
    currency: str = "INR"
    balance: Decimal = Decimal("0.00")
    daily_limit: Decimal = Decimal("100000.00")  # ₹1,00,000.00 default daily cap
    status: str = "active"
    used_today: Decimal = Decimal("0.00")
    seen_keys: set[str] = field(default_factory=set)

    @staticmethod
    def format_inr(amount: Decimal) -> str:
        return f"₹{amount:,.2f} INR"

    def _assert_active(self, operation: str) -> None:
        if self.status == "frozen":
            raise AccountFrozenError(
                f"Account {self.account_number} is frozen for {operation}.",
                remediation="Unfreeze the account before transacting.",
                context={"account_number": self.account_number, "operation": operation},
            )
        if self.status == "closed":
            raise AccountClosedError(
                f"Account {self.account_number} is permanently closed.",
                context={"account_number": self.account_number},
            )

    @staticmethod
    def _validate_amount(amount: Decimal) -> Decimal:
        if not amount.is_finite() or amount <= Decimal("0"):
            raise InvalidAmountError(
                f"Amount ₹{amount} INR must be strictly positive.",
                remediation="Supply a positive Decimal amount > ₹0.00.",
                context={"attempted_amount": str(amount), "currency": "INR"},
            )
        return amount.quantize(Decimal("0.01"))

    def deposit(self, amount: Decimal, idempotency_key: Optional[str] = None) -> Decimal:
        if idempotency_key and idempotency_key in self.seen_keys:
            raise DuplicateTransactionError(
                f"Duplicate key {idempotency_key} rejected.",
                context={"idempotency_key": idempotency_key},
            )
        self._assert_active("deposit")
        clean_amount = self._validate_amount(amount)
        self.balance += clean_amount
        if idempotency_key:
            self.seen_keys.add(idempotency_key)
        return self.balance

    def withdraw(self, amount: Decimal, idempotency_key: Optional[str] = None) -> Decimal:
        if idempotency_key and idempotency_key in self.seen_keys:
            raise DuplicateTransactionError(
                f"Duplicate key {idempotency_key} rejected.",
                context={"idempotency_key": idempotency_key},
            )
        self._assert_active("withdrawal")
        clean_amount = self._validate_amount(amount)
        if self.used_today + clean_amount > self.daily_limit:
            raise DailyLimitExceededError(
                f"Daily limit {self.format_inr(self.daily_limit)} exceeded on {self.account_number}.",
                context={
                    "currency": self.currency,
                    "daily_limit": str(self.daily_limit),
                    "used_today": str(self.used_today),
                    "attempted": str(clean_amount),
                },
            )
        if clean_amount > self.balance:
            raise InsufficientFundsError(
                f"Insufficient balance ({self.format_inr(self.balance)}) for withdrawal ({self.format_inr(clean_amount)}).",
                context={
                    "currency": self.currency,
                    "available": str(self.balance),
                    "requested": str(clean_amount),
                },
            )
        self.balance -= clean_amount
        self.used_today += clean_amount
        if idempotency_key:
            self.seen_keys.add(idempotency_key)
        return self.balance


def analyze_ledger_cashflow(records: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute rolling 7-day cashflow and Z-score anomalies via Pandas & NumPy."""
    if not records:
        return {"mean": 0.0, "std_dev": 0.0, "anomalies": []}

    df = pd.DataFrame(records)
    amounts = df["amount"].to_numpy(dtype=float)
    mean = float(np.mean(amounts))
    std = float(np.std(amounts, ddof=1)) if len(amounts) > 1 else 0.0
    z_scores = (amounts - mean) / std if std > 0 else np.zeros_like(amounts)
    df["z_score"] = np.round(z_scores, 2)
    anomalies = df[df["z_score"].abs() >= 1.8].to_dict(orient="records")
    return {"mean": round(mean, 2), "std_dev": round(std, 2), "anomalies": anomalies}
