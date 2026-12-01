from app.services.ml_classifier import ScamClassifier, load_corpus


def test_corpus_is_labelled_and_balanced_enough():
    rows = load_corpus()
    assert len(rows) >= 100
    labels = {label for _, label in rows}
    assert "normal" in labels
    assert len(labels) >= 6


def test_classifier_trains_and_separates_scam_from_normal():
    clf = ScamClassifier()
    metrics = clf._train(load_corpus())
    assert metrics["status"] == "trained"
    assert metrics["binary_scam_detection"]["recall"] >= 0.7

    scam = clf.predict(
        "Tai khoan cua ban se bi khoa trong 24h, dang nhap tai vcb-capnhat.top de xac thuc ngay"
    )
    normal = clf.predict("Don hang cua ban da duoc giao thanh cong luc 14:20. Cam on ban.")
    assert scam.scam_probability > normal.scam_probability


def test_untrained_classifier_returns_unknown_not_a_guess():
    clf = ScamClassifier()
    pred = clf.predict("bat ky noi dung nao")
    assert pred.label == "unknown"
    assert pred.status == "untrained"
    assert pred.scam_probability == 0.0
